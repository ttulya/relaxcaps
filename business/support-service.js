'use strict';
const {randomBytes,randomUUID,createHash}=require('crypto');
const {fail}=require('./errors');
const {OperationLock}=require('../infrastructure/operation-lock');
const hash=value=>createHash('sha256').update(value).digest('hex');
const COOKIE='relaxcaps_support';
function text(value,max,label,{optional=false}={}) {
  if(optional&&(value===undefined||value===null||value===''))return '';
  if(typeof value!=='string'||!value.trim()||value.trim().length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))fail('SUPPORT_VALIDATION',label);
  return value.trim();
}
function validateIdentityConfirmation(body={}) {
  if(body.identityVerified!==true)fail('IDENTITY_CONFIRMATION','Сначала подтвердите личность пользователя.');
  return text(body.verificationNote,180,'Укажите, как вы подтвердили личность пользователя.');
}
class SupportService {
  constructor({repository,clock,logger}){Object.assign(this,{repository,clock,logger});this.lock=new OperationLock();this.limits=new Map();}
  now(){return this.clock.now().toISOString();}
  admin(user){if(!user)fail('AUTH_REQUIRED','Сначала войдите в аккаунт.',401);if(!user.isAdmin)fail('ADMIN_REQUIRED','Доступ только для администратора.',403);}
  limit(key,max,window=60000){const now=this.clock.now().getTime();for(const[k,e]of this.limits)if(e.until<=now)this.limits.delete(k);let entry=this.limits.get(key);if(!entry)this.limits.set(key,entry={count:0,until:now+window});if(++entry.count>max)fail('RATE_LIMIT','Слишком много сообщений. Попробуйте немного позже.',429);}
  cookie(req){const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);return token&&/^[a-f0-9]{64}$/.test(token)?hash(token):null;}
  safe(thread){const {guestHash,guestExpires,...safe}=thread;return safe;}
  async own(req){return this.repository.find(req.user?.id||null,this.cookie(req),this.now());}
  async authorized(req,id,admin=false){if(admin)this.admin(req.user);const thread=await this.repository.get(id);if(!thread)fail('SUPPORT_NOT_FOUND','Обращение не найдено.',404);
    if(!admin&&!(req.user?thread.userId===req.user.id:!thread.userId&&thread.guestHash===this.cookie(req)&&thread.guestExpires>this.now()))fail('SUPPORT_NOT_FOUND','Обращение не найдено.',404);return thread;}
  async view(req,id,admin=false){const thread=await this.authorized(req,id,admin);return {thread:this.safe(thread),messages:await this.repository.history(id)};}
  async create(req,res){this.limit('create:'+req.ip,5,3600000);const body=req.body||{};
    const name=req.user?`${req.user.firstName} ${req.user.lastName}`:text(body.name,100,'Укажите имя, до 100 символов.');
    const login=req.user?.login||text(body.login,100,'Логин слишком длинный.',{optional:true});
    const contact=text(body.contact,180,'Контакт слишком длинный.',{optional:true});
    const subject=text(body.subject,100,'Укажите тему обращения.');const message=text(body.message,2000,'Напишите сообщение, до 2000 символов.');
    return this.lock.run(async()=>{
      const existing=await this.own(req);if(existing?.status==='open')fail('SUPPORT_EXISTS','У вас уже есть открытый диалог. Продолжите переписку в нём.',409);
      const secret=randomBytes(32).toString('hex'),now=this.now();
      const thread={id:randomUUID(),userId:req.user?.id||null,guestHash:hash(secret),guestExpires:new Date(this.clock.now().getTime()+7*86400000).toISOString(),name,login,contact,subject,status:'open',createdAt:now,updatedAt:now,adminReadAt:null,guestReadAt:null};
      await this.repository.create(thread,message);
      res.cookie(COOKIE,secret,{httpOnly:true,sameSite:'strict',secure:req.secure,maxAge:7*86400000,path:'/api/support'});
      this.logger.record('support.created',{userId:req.user?.id});return {thread:this.safe(thread),messages:await this.repository.history(thread.id)};
    });}
  async reply(req,id,admin=false){if(admin)this.admin(req.user);this.limit('message:'+(req.user?.id||this.cookie(req)||req.ip),20);
    const body=text(req.body?.message,2000,'Напишите сообщение, до 2000 символов.');
    return this.lock.run(async()=>{const thread=await this.authorized(req,id,admin);if(thread.status!=='open')fail('SUPPORT_CLOSED','Диалог завершён. Создайте новое обращение или попросите администратора открыть диалог.');
      if((await this.repository.history(id)).length>=200)fail('SUPPORT_FULL','В диалоге уже 200 сообщений. Завершите его и создайте новое обращение.');
      const message=await this.repository.append(id,admin?'admin':'guest',body,this.now());this.logger.record(admin?'support.replied':'support.message',{userId:req.user?.id});return message;});}
  async status(req,id,admin=false){const status=req.body?.status;if(!['open','closed'].includes(status)||(!admin&&status!=='closed'))fail('SUPPORT_STATUS','Выберите допустимый статус диалога.');
    return this.lock.run(async()=>{await this.authorized(req,id,admin);await this.repository.status(id,status,this.now());this.logger.record('support.status',{userId:req.user?.id,status});return {ok:true};});}
  async list(req){this.admin(req.user);const query=text(req.query.q||'',100,'Поиск слишком длинный.',{optional:true}).toLocaleLowerCase('ru');const status=req.query.status||'';
    if(!['','open','closed'].includes(status))fail('SUPPORT_STATUS','Выберите допустимый статус диалога.');
    return(await this.repository.list()).filter(t=>(!status||t.status===status)&&(!query||[t.name,t.login,t.contact,t.subject,t.lastMessage].join(' ').toLocaleLowerCase('ru').includes(query))).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)).map(t=>this.safe(t));}
}
function installSupport({app,repository,clock,logger}){
  const service=new SupportService({repository,clock,logger});
  app.get('/api/support/thread',async(req,res)=>{const thread=await service.own(req);res.json(thread?await service.view(req,thread.id):{thread:null,messages:[]});});
  app.post('/api/support/thread',async(req,res)=>res.status(201).json(await service.create(req,res)));
  app.get('/api/support/threads/:id',async(req,res)=>res.json(await service.view(req,req.params.id)));
  app.post('/api/support/threads/:id/messages',async(req,res)=>res.status(201).json(await service.reply(req,req.params.id)));
  app.patch('/api/support/threads/:id',async(req,res)=>res.json(await service.status(req,req.params.id)));
  app.get('/api/admin/support',async(req,res)=>res.json(await service.list(req)));
  app.get('/api/admin/support/:id',async(req,res)=>res.json(await service.view(req,req.params.id,true)));
  app.post('/api/admin/support/:id/messages',async(req,res)=>res.status(201).json(await service.reply(req,req.params.id,true)));
  app.patch('/api/admin/support/:id',async(req,res)=>res.json(await service.status(req,req.params.id,true)));
  for(const admin of[false,true])app.post(admin?'/api/admin/support/:id/read':'/api/support/threads/:id/read',async(req,res)=>{await service.authorized(req,req.params.id,admin);await repository.markRead(req.params.id,admin?'admin':'guest',service.now());res.json({ok:true});});
  return service;
}
module.exports={SupportService,installSupport,validateIdentityConfirmation};
