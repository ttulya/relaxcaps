'use strict';
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('crypto');
const {createApplication}=require('../app');
const {query,param}=require('../infrastructure/sql-client');
(async()=>{
  const context=createApplication({storage:'sql',rate:480.5});
  let userId,server;
  try {
    await context.initialize();
    const login='labcheck_'+randomBytes(5).toString('hex');
    const user=await context.createAccount({firstName:'Проверка',lastName:'Лабораторная',phone:'77000009999',login,password:'LocalTest12345'});
    userId=user.id;
    const future=new Date(Date.now()+30*86400000);
    const date=require('../validation').venueNow(future).date;
    const booking=await context.services.bookings.create(user,{name:'Проверка Лабораторная',phone:'77000009999',date,time:'03:17',duration:2});
    assert.equal((await context.services.bookings.get(user,booking.id)).amount,4805);
    assert.equal(Number((await context.services.bookings.get(user,booking.id)).rate),480.5);
    const request={method:'card',scenario:'success',acceptedDemo:true,idempotencyKey:randomUUID()};
    const paid=await context.services.payments.pay(user,booking.id,request);
    assert.equal(paid.payment.status,'paid');
    assert.equal((await context.services.payments.pay(user,booking.id,request)).payment.id,paid.payment.id);
    assert.equal((await context.services.payments.receipt(user,booking.id)).payment.amount,4805);
    const cancelled=await context.services.payments.cancel(user,booking.id);
    assert.equal(cancelled.booking.paymentStatus,'refunded');
    assert.equal((await context.services.payments.receipt(user,booking.id)).payment.status,'refunded');
    server=context.app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
    const base=`http://127.0.0.1:${server.address().port}`;
    const loginResponse=await fetch(base+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({login,password:'LocalTest12345'})});
    assert.equal(loginResponse.status,200);const cookie=loginResponse.headers.get('set-cookie').split(';')[0];
    const me=await fetch(base+'/api/auth/me',{headers:{Cookie:cookie}});assert.equal((await me.json()).user.id,userId);
    const rows=await fetch(base+'/api/bookings',{headers:{Cookie:cookie}});assert.ok((await rows.json()).some(row=>row.id===booking.id));
    assert.equal((await fetch(base+'/api/auth/logout',{method:'POST',headers:{Cookie:cookie}})).status,200);
    const loggedOut=await fetch(base+'/api/auth/me',{headers:{Cookie:cookie}});assert.equal((await loggedOut.json()).user,null);
    console.log('SQL smoke OK: initialize, create, read, pay, replay, receipt, cancel, refund, HTTP login/session/list/logout.');
  } finally {
    if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
    // Remove only the temporary account created by this script and its own rows.
    if(userId) await query(`SET XACT_ABORT ON; BEGIN TRANSACTION;
      DELETE FROM dbo.RelaxCapsPayments WHERE UserId=@user;
      DELETE FROM dbo.Bookings WHERE UserId=@user;
      DELETE FROM dbo.Sessions WHERE UserId=@user;
      DELETE FROM dbo.PasswordRecovery WHERE UserId=@user;
      DELETE FROM dbo.Users WHERE Id=@user;
      COMMIT;`,[param('@user','Int',userId)]);
  }
})().catch(error=>{console.error('SQL smoke failed:',error.message);process.exitCode=1;});
