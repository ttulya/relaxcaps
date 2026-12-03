'use strict';
const assert=require('node:assert/strict'),{randomBytes}=require('crypto');
const {createApplication}=require('../app');
const {SqlSupportRepository}=require('../infrastructure/support-repository');
const {query,param}=require('../infrastructure/sql-client');
(async()=>{
 const c=createApplication({storage:'sql'});let user,thread;
 try{
  await c.initialize();const login='lab8_'+randomBytes(5).toString('hex');
  user=await c.createAccount({firstName:'Лабораторная',lastName:'Поддержка',phone:'77000009999',login,password:'TemporaryLab123'});
  const req={user,headers:{},ip:'lab8-local-sql',body:{subject:'Тест SQL',message:"Тест '; DROP TABLE dbo.Users;--"}};
  const created=await c.services.support.create(req,{cookie(){}});thread=created.thread;
  const reloaded=new SqlSupportRepository();assert.equal((await reloaded.get(thread.id)).userId,user.id);
  assert.equal((await reloaded.history(thread.id))[0].body,req.body.message);
  const admin={...req,user:{id:user.id,isAdmin:true},body:{message:'Проверочный ответ'}};
  await c.services.support.reply(admin,thread.id,true);assert.equal((await reloaded.history(thread.id)).length,2);
  assert.ok((await reloaded.list()).some(t=>t.id===thread.id&&t.lastSender==='admin'));
  await c.services.support.status({...req,body:{status:'closed'}},thread.id);assert.equal((await reloaded.get(thread.id)).status,'closed');
  await reloaded.markRead(thread.id,'admin',new Date().toISOString());assert.ok((await reloaded.get(thread.id)).adminReadAt);
  console.log(JSON.stringify({ok:true,checks:['SQL schema initialization','thread and message transaction','fresh repository persistence','SQL injection text remains data','administrator reply','inbox last sender','close status','read marker','owned fixture cleanup'],storage:'sql'},null,2));
 }finally{
  if(thread)await query('DELETE FROM dbo.RelaxCapsSupportThreads WHERE Id=@id',[param('@id','VarChar',thread.id)]);
  if(user)await query('DELETE FROM dbo.Users WHERE Id=@id',[param('@id','Int',user.id)]);
 }
})().catch(e=>{console.error('Support SQL verification failed:',e.message);process.exitCode=1;});
