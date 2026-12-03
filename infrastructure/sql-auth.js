'use strict';
const express=require('express');
const {validateAccount}=require('../business/account-validation');
const {query,param}=require('./sql-client');
const {randomBytes,pbkdf2,timingSafeEqual,createHash}=require('crypto');
const {promisify}=require('util');
const derive=promisify(pbkdf2);
const {verifyPassword}=require('../credentials');
const {fail}=require('../business/errors');
const {validateIdentityConfirmation}=require('../business/support-service');
module.exports=function createSqlAuth({logger}={}){
const app=express.Router();
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next);
const recovery=require('../recovery')({query,param});

async function initialize() {
 await query(`IF COL_LENGTH('dbo.Users','IsAdmin') IS NULL
 ALTER TABLE dbo.Users ADD IsAdmin bit NOT NULL CONSTRAINT DF_RelaxCaps_IsAdmin DEFAULT 0;
 IF COL_LENGTH('dbo.Users','PasswordIterations') IS NULL
 ALTER TABLE dbo.Users ADD PasswordIterations int NULL;`);
 await recovery.initialize();
 await query(`IF COL_LENGTH('dbo.Users','Email') IS NULL ALTER TABLE dbo.Users ADD Email nvarchar(254) NULL;`);
 await query(`IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name='UX_RelaxCaps_Users_Email' AND object_id=OBJECT_ID('dbo.Users'))
 CREATE UNIQUE INDEX UX_RelaxCaps_Users_Email ON dbo.Users(Email) WHERE Email IS NOT NULL;
 IF OBJECT_ID('dbo.EmailPasswordRecovery','U') IS NULL CREATE TABLE dbo.EmailPasswordRecovery (
 UserId int NOT NULL PRIMARY KEY REFERENCES dbo.Users(Id) ON DELETE CASCADE,
 Email nvarchar(254) NOT NULL, CodeHash char(64) NOT NULL, ExpiresAt datetime2 NOT NULL);`);
 await query(`IF COL_LENGTH('dbo.EmailPasswordRecovery','CodeSalt') IS NULL
 ALTER TABLE dbo.EmailPasswordRecovery ADD CodeSalt varchar(64) NULL;
 IF COL_LENGTH('dbo.EmailPasswordRecovery','Attempts') IS NULL
 ALTER TABLE dbo.EmailPasswordRecovery ADD Attempts int NOT NULL CONSTRAINT DF_RelaxCaps_EmailRecovery_Attempts DEFAULT 5 WITH VALUES;`);
}
async function createAccount(data,isAdmin=false) {
 const error=validateAccount(data);
 if(error) throw Object.assign(new Error(error),{status:400});
 const salt=randomBytes(32).toString('base64');
 const iterations=210000;
 const hash=(await derive(data.password,Buffer.from(salt,'base64'),iterations,64,'sha512')).toString('base64');
 const rows=await query(`SET XACT_ABORT ON;
 BEGIN TRANSACTION;
 IF EXISTS (SELECT 1 FROM dbo.Users WITH (UPDLOCK,HOLDLOCK) WHERE Login=@login)
 BEGIN ROLLBACK; SELECT CAST(1 AS bit) AS duplicate; END
 ELSE IF @email IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.Users WITH (UPDLOCK,HOLDLOCK) WHERE Email=@email)
 BEGIN ROLLBACK; SELECT CAST(1 AS bit) AS duplicateEmail; END
 ELSE BEGIN
 INSERT INTO dbo.Users (FirstName,LastName,Phone,Login,Email,PasswordHash,PasswordSalt,CreatedAt,IsAdmin,PasswordIterations)
 OUTPUT inserted.Id AS id, inserted.FirstName AS firstName, inserted.LastName AS lastName,
 inserted.Phone AS phone, inserted.Login AS login, inserted.Email AS email, inserted.IsAdmin AS isAdmin
 VALUES (@first,@last,@phone,@login,@email,@hash,@salt,SYSDATETIME(),@admin,@iterations);
 COMMIT; END`,[
 param('@first','NVarChar',data.firstName.trim()),param('@last','NVarChar',data.lastName.trim()),
 param('@phone','NVarChar',data.phone),param('@login','NVarChar',data.login),param('@email','NVarChar',data.email?.trim().toLowerCase() || null),
 param('@hash','VarChar',hash),param('@salt','VarChar',salt),param('@admin','Bit',isAdmin),param('@iterations','Int',iterations)]);
 if(rows[0]?.duplicate) throw Object.assign(new Error('Этот логин уже занят.'),{status:409});
 if(rows[0]?.duplicateEmail) fail('DUPLICATE_EMAIL','Эта почта уже привязана к другому аккаунту.',409);
 return rows[0];
}
const publicUser=u=>({id:u.id,firstName:u.firstName,lastName:u.lastName,phone:u.phone,login:u.login,email:u.email||null,isAdmin:!!u.isAdmin});
const tokenHash=token=>createHash('sha256').update(token).digest('hex');
async function createSession(user,res) {
 const token=randomBytes(32).toString('hex');
 await query(`INSERT INTO dbo.Sessions (TokenHash,UserId,ExpiresAt)
 VALUES (@token,@user,DATEADD(hour,8,SYSUTCDATETIME()))`,[
 param('@token','Char',tokenHash(token)),param('@user','Int',user.id)]);
 res.cookie('relaxcaps_session',token,{httpOnly:true,sameSite:'strict',maxAge:8*3600000,path:'/'});
}
// Запросы с другого сайта не могут менять данные.
app.use((req,res,next)=>{
 if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.headers.origin&&
 req.headers.origin!==`http://${req.headers.host}`) return res.status(403).json({error:'Недопустимый источник запроса'});
 next();
});

app.use(async(req,res,next)=>{
 try {
  // Публичные страницы и ресурсы не требуют SQL-запроса для каждой загрузки.
  if(req.path!=='/admin.html' && !req.path.startsWith('/api/')) return next();
  const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('relaxcaps_session='))?.slice('relaxcaps_session='.length);
  if(token&&/^[a-f0-9]{64}$/.test(token)) {
   const rows=await query(`SELECT u.Id AS id,u.FirstName AS firstName,u.LastName AS lastName,
    u.Phone AS phone,u.Login AS login,u.Email AS email,u.IsAdmin AS isAdmin
    FROM dbo.Sessions s JOIN dbo.Users u ON u.Id=s.UserId
    WHERE s.TokenHash=@token AND s.ExpiresAt>SYSUTCDATETIME()`,[param('@token','Char',tokenHash(token))]);
   req.user=rows[0]?publicUser(rows[0]):null;
   req.sessionToken=token;
  }
  next();
 }catch(e){next(e);}
});
const requireUser=(req,res,next)=>req.user?next():res.status(401).json({error:'Сначала войдите в аккаунт.'});
const requireAdmin=(req,res,next)=>req.user?.isAdmin?next():res.status(req.user?403:401).json({error:'Доступ только для администратора.'});
const attempts=new Map();
function limitAuth(req,res,next) {
 const key=req.path+':'+req.ip;
 const now=Date.now();
 let item=attempts.get(key);
 if(!item||now-item.start>60000) {item={start:now,count:0};attempts.set(key,item);}
 if(++item.count>10) return res.status(429).json({error:'Слишком много попыток. Подождите минуту.'});
 next();
}
const resetAttempts=new Map();
function limitReset(req,res,next) {
 const now=Date.now();
 let entry=resetAttempts.get(req.ip);
 if(!entry||now-entry.start>15*60*1000) {entry={start:now,count:0};resetAttempts.set(req.ip,entry);}
 if(++entry.count>8) return res.status(429).json({error:'Слишком много попыток восстановления. Повторите через 15 минут.'});
 next();
}
app.post('/api/auth/recovery-code',requireUser,limitAuth,wrap(async(req,res)=>{
 const result=await recovery.issueForSelf(req.user.id,req.body?.password);
 res.set('Cache-Control','no-store');
 res.json({...result,login:req.user.login});
}));
app.post('/api/admin/recovery-code',requireAdmin,limitAuth,wrap(async(req,res)=>{
 validateIdentityConfirmation(req.body);
 const result=await recovery.issueForCustomer(req.user,req.body?.login,req.body?.password);
 logger?.record('recovery.admin.issued',{userId:req.user.id});
 res.set('Cache-Control','no-store');
 res.json(result);
}));
app.post('/api/auth/reset-password',limitReset,wrap(async(req,res)=>{
 await recovery.reset(req.body);
 if(!req.user||req.user.login===req.body.login?.trim()) res.clearCookie('relaxcaps_session',{path:'/'});
 res.set('Cache-Control','no-store');
 res.json({ok:true,message:'Пароль изменён. Войдите с новым паролем и создайте новый резервный код.'});
}));
app.get('/api/auth/me',(req,res)=>res.json({user:req.user||null}));
app.post('/api/auth/register',limitAuth,wrap(async(req,res)=>{
 const user=await createAccount(req.body,false);
 const recoveryCode=await recovery.issue(user.id);
 await createSession(user,res);
 res.set('Cache-Control','no-store');
 res.status(201).json({user:publicUser(user),recoveryCode:recoveryCode.code});
}));
app.post('/api/auth/login',limitAuth,wrap(async(req,res)=>{
 const {login,password}=req.body || {};
 if(typeof login!=='string'||login.length>100||typeof password!=='string'||password.length>128) return res.status(400).json({error:'Введите логин и пароль.'});
 const rows=await query(`SELECT Id AS id,FirstName AS firstName,LastName AS lastName,Phone AS phone,
 Login AS login,Email AS email,IsAdmin AS isAdmin,PasswordHash AS hash,PasswordSalt AS salt,PasswordIterations AS iterations
 FROM dbo.Users WHERE Login=@login`,[param('@login','NVarChar',login)]);
 const user=rows[0];
 if(user&&!user.iterations) return res.status(401).json({error:'Этот аккаунт создан прежней версией. Его формат пароля нужно отдельно подключить; пока создайте новый аккаунт с другим логином.'});
 const salt=user?Buffer.from(user.salt,'base64'):Buffer.alloc(32);
 const hash=await derive(password,salt,user?.iterations||210000,64,'sha512');
 const expected=user?Buffer.from(user.hash,'base64'):Buffer.alloc(64);
 if(!user||expected.length!==hash.length||!timingSafeEqual(expected,hash)) return res.status(401).json({error:'Неверный логин или пароль.'});
 await createSession(user,res);
 res.json({user:publicUser(user)});
}));
app.post('/api/auth/logout',wrap(async(req,res)=>{
 if(req.sessionToken) await query('DELETE FROM dbo.Sessions WHERE TokenHash=@token',[param('@token','Char',tokenHash(req.sessionToken))]);
 res.clearCookie('relaxcaps_session',{path:'/'});res.json({ok:true});
}));

async function findByEmail(email) {
 const rows=await query('SELECT Id AS id,Email AS email FROM dbo.Users WHERE Email=@email',[param('@email','NVarChar',email)]);
 return rows[0]||null;
}
async function saveEmailRecovery(userId,email,codeHash,expires,salt=null) {
 await query(`SET XACT_ABORT ON; BEGIN TRANSACTION;
 IF EXISTS (SELECT 1 FROM dbo.Users WITH (UPDLOCK,HOLDLOCK) WHERE Id=@id AND Email=@email) BEGIN
 DELETE FROM dbo.EmailPasswordRecovery WHERE UserId=@id;
 INSERT INTO dbo.EmailPasswordRecovery(UserId,Email,CodeHash,ExpiresAt,CodeSalt,Attempts) VALUES(@id,@email,@hash,@expires,@salt,5); END;
 COMMIT;`,[param('@id','Int',userId),param('@email','NVarChar',email),param('@hash','Char',codeHash),param('@expires','DateTime2',expires.toISOString()),param('@salt','VarChar',salt)]);
}
async function getEmailRecovery(email) {
 const rows=await query(`SELECT r.CodeSalt AS salt FROM dbo.EmailPasswordRecovery r
 JOIN dbo.Users u ON u.Id=r.UserId WHERE r.Email=@email AND u.Email=@email`,[param('@email','NVarChar',email)]);
 return rows[0]||null;
}
async function revokeEmailRecovery(userId,codeHash) {
 await query('DELETE FROM dbo.EmailPasswordRecovery WHERE UserId=@id AND CodeHash=@hash',[param('@id','Int',userId),param('@hash','Char',codeHash)]);
}
async function consumeEmailRecovery(email,codeHash,next,now) {
 const rows=await query(`SET XACT_ABORT ON; BEGIN TRANSACTION;
 DECLARE @id int, @actual char(64);
 SELECT @id=u.Id,@actual=r.CodeHash FROM dbo.Users u WITH (UPDLOCK,HOLDLOCK) JOIN dbo.EmailPasswordRecovery r WITH (UPDLOCK,HOLDLOCK) ON r.UserId=u.Id
 WHERE u.Email=@email AND r.Email=@email AND r.ExpiresAt>@now AND r.Attempts>0;
 IF @id IS NULL BEGIN ROLLBACK; SELECT CAST(0 AS bit) AS changed; RETURN; END;
 IF @actual<>@code BEGIN
 UPDATE dbo.EmailPasswordRecovery SET Attempts=Attempts-1 WHERE UserId=@id;
 COMMIT; SELECT CAST(0 AS bit) AS changed; RETURN; END;
 UPDATE dbo.Users SET PasswordHash=@hash,PasswordSalt=@salt,PasswordIterations=@iterations WHERE Id=@id;
 DELETE FROM dbo.EmailPasswordRecovery WHERE UserId=@id;
 DELETE FROM dbo.PasswordRecovery WHERE UserId=@id;
 DELETE FROM dbo.Sessions WHERE UserId=@id;
 COMMIT; SELECT CAST(1 AS bit) AS changed;`,[param('@email','NVarChar',email),param('@code','Char',codeHash),
 param('@now','DateTime2',now.toISOString()),param('@hash','VarChar',next.hash),param('@salt','VarChar',next.salt),param('@iterations','Int',next.iterations)]);
 return Boolean(rows[0]?.changed);
}
async function updateEmail(userId,email,password) {
 const rows=await query('SELECT PasswordHash AS hash,PasswordSalt AS salt,PasswordIterations AS iterations FROM dbo.Users WHERE Id=@id',[param('@id','Int',userId)]);
 if(!await verifyPassword(password,rows[0])) fail('INVALID_PASSWORD','Текущий пароль указан неверно.');
 const result=await query(`SET XACT_ABORT ON; BEGIN TRANSACTION;
 IF EXISTS (SELECT 1 FROM dbo.Users WITH (UPDLOCK,HOLDLOCK) WHERE Email=@email AND Id<>@id)
 BEGIN ROLLBACK; SELECT CAST(1 AS bit) AS duplicate; RETURN; END;
 UPDATE dbo.Users SET Email=@email WHERE Id=@id;
 DELETE FROM dbo.EmailPasswordRecovery WHERE UserId=@id;
 SELECT Id AS id,FirstName AS firstName,LastName AS lastName,Phone AS phone,Login AS login,Email AS email,IsAdmin AS isAdmin FROM dbo.Users WHERE Id=@id;
 COMMIT;`,[param('@id','Int',userId),param('@email','NVarChar',email)]);
 if(result[0]?.duplicate) fail('DUPLICATE_EMAIL','Эта почта уже привязана к другому аккаунту.',409);
 return publicUser(result[0]);
}
return {initialize,createAccount,findByEmail,saveEmailRecovery,getEmailRecovery,revokeEmailRecovery,consumeEmailRecovery,updateEmail,middleware(){return (req,res,next)=>next();},router(){return app;}};
};
