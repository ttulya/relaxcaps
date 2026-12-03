'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createApplication} = require('../../app');
test('Email recovery: delivery, single-use code, session revocation, and new password',async() => {
  const sent = [];
  const context = createApplication({storage:'memory',mailer:{configured:true,sendRecovery:async message => sent.push(message)}});
  await context.initialize();
  const server = context.app.listen(0,'127.0.0.1');
  await new Promise(resolve => server.once('listening',resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(route,body,method='POST',cookie) {
    const result = await fetch(base+route,{method,headers:{'Content-Type':'application/json',...(cookie ? {Cookie:cookie} : {})},body:body ? JSON.stringify(body) : undefined});
    return {status:result.status,body:await result.json(),cookie:result.headers.get('set-cookie')?.split(';')[0]};
  }
  try {
    const registration = await request('/api/auth/register',{firstName:'Тест',lastName:'Почта',phone:'77001234567',login:'email_user',email:'Owner@Example.com',password:'Password123'});
    assert.equal(registration.status,201); assert.equal(registration.body.user.email,'owner@example.com');
    const response = await request('/api/auth/forgot-password',{email:'OWNER@example.com'});
    await context.services.emailRecovery.waitForDelivery();
    assert.equal(response.status,200); assert.equal(sent.length,1);
    assert.ok(!JSON.stringify(response.body).includes(sent[0].code));
    const body = {email:'owner@example.com',code:sent[0].code,password:'NewPassword456',passwordConfirm:'NewPassword456'};
    assert.equal((await request('/api/auth/reset-email-password',{...body,code:'0'.repeat(32)})).status,400);
    assert.equal((await request('/api/auth/reset-email-password',body)).status,200);
    assert.equal((await request('/api/auth/me',null,'GET',registration.cookie)).body.user,null);
    assert.equal((await request('/api/auth/reset-email-password',body)).status,400);
    assert.equal((await request('/api/auth/login',{login:'email_user',password:'Password123'})).status,401);
    assert.equal((await request('/api/auth/login',{login:'email_user',password:'NewPassword456'})).status,200);
    assert.equal((await request('/api/auth/reset-password',{login:'email_user',code:registration.body.recoveryCode,password:'BackupPassword123',passwordConfirm:'BackupPassword123'})).status,400);
    const unknown = await request('/api/auth/forgot-password',{email:'unknown@example.com'});
    assert.deepEqual(unknown.body,response.body);
    assert.equal((await request('/api/auth/forgot-password',{email:'owner@example.com'})).status,429);
  } finally { await context.services.emailRecovery.waitForDelivery(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
test('Email recovery expires and changing the email invalidates an outstanding code',async() => {
  let now = new Date('2026-12-01T12:00:00Z');
  const sent = [];
  const context = createApplication({storage:'memory',clock:{now:() => now},mailer:{configured:true,sendRecovery:async message => sent.push(message)}});
  await context.initialize();
  const user = await context.createAccount({firstName:'Тест',lastName:'Почта',phone:'77001234567',login:'expiry_user',email:'expiry@example.com',password:'Password123'});
  const {createHash} = require('crypto'); const hash = value => createHash('sha256').update(value).digest('hex');
  const next = await require('../../credentials').hashPassword('NextPassword123');
  await context.auth.saveEmailRecovery(user.id,user.email,hash('secret'),new Date(now.getTime()+900000));
  now = new Date(now.getTime()+900001);
  assert.equal(await context.auth.consumeEmailRecovery(user.email,hash('secret'),next,now),false);
  await context.auth.saveEmailRecovery(user.id,user.email,hash('new'),new Date(now.getTime()+900000));
  await assert.rejects(context.auth.updateEmail(user.id,'next@example.com','wrong'));
  await context.auth.updateEmail(user.id,'next@example.com','Password123');
  assert.equal(await context.auth.consumeEmailRecovery('next@example.com',hash('new'),next,now),false);
});
