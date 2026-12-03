const {randomBytes,createHash}=require('crypto');
const {hashPassword,verifyPassword,validatePassword}=require('./credentials');
const failure=(message,status=400)=>Object.assign(new Error(message),{status});
module.exports=({query,param})=>{
  async function initialize() {
    await query(`IF OBJECT_ID('dbo.PasswordRecovery','U') IS NULL
    CREATE TABLE dbo.PasswordRecovery (
      UserId int NOT NULL PRIMARY KEY,
      CodeHash char(64) NOT NULL,
      ExpiresAt datetime2 NULL,
      CreatedAt datetime2 NOT NULL DEFAULT SYSUTCDATETIME(),
      CONSTRAINT FK_PasswordRecovery_Users FOREIGN KEY (UserId) REFERENCES dbo.Users(Id) ON DELETE CASCADE
    );`);
  }
  async function verifyCurrentPassword(userId,password) {
    const users=await query(`SELECT PasswordHash AS hash,PasswordSalt AS salt,PasswordIterations AS iterations
      FROM dbo.Users WHERE Id=@id`,[param('@id','Int',userId)]);
    return verifyPassword(password,users[0]);
  }
  async function issue(userId,{temporary=false}={}) {
    const secret=randomBytes(16).toString('hex');
    const code=secret.toUpperCase().match(/.{8}/g).join('-');
    const codeHash=createHash('sha256').update(secret).digest('hex');
    const rows=await query(`SET XACT_ABORT ON;
      BEGIN TRANSACTION;
      DECLARE @expires datetime2=CASE WHEN @temporary=1 THEN DATEADD(minute,30,SYSUTCDATETIME()) ELSE NULL END;
      IF EXISTS (SELECT 1 FROM dbo.PasswordRecovery WITH (UPDLOCK,HOLDLOCK) WHERE UserId=@user)
        UPDATE dbo.PasswordRecovery SET CodeHash=@hash,ExpiresAt=@expires,CreatedAt=SYSUTCDATETIME() WHERE UserId=@user;
      ELSE INSERT INTO dbo.PasswordRecovery (UserId,CodeHash,ExpiresAt) VALUES (@user,@hash,@expires);
      COMMIT;
      SELECT CONVERT(varchar(33),@expires,126)+'Z' AS expiresAt;`,[
      param('@user','Int',userId),param('@hash','Char',codeHash),param('@temporary','Bit',temporary)]);
    return {code,expiresAt:rows[0]?.expiresAt||null};
  }
  async function issueForSelf(userId,password) {
    if(!await verifyCurrentPassword(userId,password)) throw failure('Текущий пароль указан неверно.');
    return issue(userId);
  }
  async function issueForCustomer(admin,login,password) {
    if(typeof login!=='string'||!login.trim()||login.length>100) throw failure('Введите логин пользователя.');
    if(!await verifyCurrentPassword(admin.id,password)) throw failure('Пароль администратора указан неверно.');
    const users=await query('SELECT Id AS id,Login AS login,IsAdmin AS isAdmin FROM dbo.Users WHERE Login=@login',[
      param('@login','NVarChar',login.trim())]);
    const user=users[0];
    if(!user) throw failure('Пользователь с таким логином не найден.',404);
    if(user.isAdmin) throw failure('Администратор создаёт свой резервный код в личном кабинете.');
    return {...await issue(user.id,{temporary:true}),login:user.login};
  }
  async function reset({login,code,password,passwordConfirm,source}={}) {
    const passwordError=validatePassword(password);
    if(passwordError) throw failure(passwordError);
    if(password!==passwordConfirm) throw failure('Пароли не совпадают.');
    const invalidCode='Неверный, просроченный или уже использованный код восстановления.';
    if(typeof login!=='string'||!login.trim()||login.length>100||typeof code!=='string'||code.length>80) throw failure(invalidCode);
    const secret=code.replace(/[\s-]/g,'').toLowerCase();
    if(!/^[a-f0-9]{32}$/.test(secret)) throw failure(invalidCode);
    const codeHash=createHash('sha256').update(secret).digest('hex');
    const next=await hashPassword(password);
    // Проверка кода, смена пароля и отзыв сессий выполняются одной транзакцией.
    const rows=await query(`SET XACT_ABORT ON;
      BEGIN TRANSACTION;
      DECLARE @user int;
      SELECT @user=u.Id FROM dbo.Users u JOIN dbo.PasswordRecovery r WITH (UPDLOCK,HOLDLOCK) ON r.UserId=u.Id
      WHERE u.Login=@login AND r.CodeHash=@code AND (r.ExpiresAt IS NULL OR r.ExpiresAt>SYSUTCDATETIME())
        AND (@source<>'admin' OR r.ExpiresAt IS NOT NULL) AND (@source<>'backup' OR r.ExpiresAt IS NULL);
      IF @user IS NULL BEGIN ROLLBACK; SELECT CAST(0 AS bit) AS changed; RETURN; END;
      UPDATE dbo.Users SET PasswordHash=@hash,PasswordSalt=@salt,PasswordIterations=@iterations WHERE Id=@user;
      DELETE FROM dbo.PasswordRecovery WHERE UserId=@user;
      DELETE FROM dbo.EmailPasswordRecovery WHERE UserId=@user;
      DELETE FROM dbo.Sessions WHERE UserId=@user;
      COMMIT;
      SELECT CAST(1 AS bit) AS changed;`,[
      param('@login','NVarChar',login.trim()),param('@code','Char',codeHash),param('@source','VarChar',source||''),param('@hash','VarChar',next.hash),
      param('@salt','VarChar',next.salt),param('@iterations','Int',next.iterations)]);
    if(!rows[0]?.changed) throw failure(invalidCode);
  }
  return {initialize,issue,issueForSelf,issueForCustomer,reset};
};
