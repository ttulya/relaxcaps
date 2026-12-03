'use strict';
const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const {fixture,valid,payRequest} = require('../helpers');
let context,server,base,userCookie,otherCookie,adminCookie;
const person = (login) => ({firstName:'Тестовый',lastName:'Пользователь',phone:'77001234567',login,password:'Integration123'});
async function request(route,{cookie,body,method = 'GET',headers = {}} = {}) {
  const response = await fetch(base+route,{method,headers:{...(body !== undefined ? {'Content-Type':'application/json'} : {}),...(cookie ? {Cookie:cookie}:{}),...headers},body:body !== undefined ? JSON.stringify(body) : undefined});
  return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0],headers:response.headers};
}
async function create() { const r=await request('/api/bookings',{method:'POST',cookie:userCookie,body:valid});assert.equal(r.status,201);return r.body; }
before(async() => {
  context=fixture({capacity:100});await context.initialize();
  server=context.app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${server.address().port}`;
  userCookie=(await request('/api/auth/register',{method:'POST',body:person('customer')})).cookie;
  otherCookie=(await request('/api/auth/register',{method:'POST',body:person('otheruser')})).cookie;
  await context.createAccount(person('administrator'),true);
  adminCookie=(await request('/api/auth/login',{method:'POST',body:{login:'administrator',password:'Integration123'}})).cookie;
});
after(async() => { server?.closeAllConnections();await new Promise(resolve=>server?.close(resolve)); });
test('IT-01 create: HTTP -> auth -> booking -> repository',async() => { const b=await create();assert.equal((await context.repository.getBooking(b.id)).amount,4800); });
test('IT-02 get: owner can load a created booking',async() => { const b=await create();const r=await request('/api/bookings/'+b.id,{cookie:userCookie});assert.equal(r.status,200);assert.equal(r.body.id,b.id); });
test('IT-03 edit: UI DTO changes repository and price',async() => { const b=await create();const r=await request('/api/bookings/'+b.id,{method:'PATCH',cookie:userCookie,body:{duration:3}});assert.equal(r.status,200);assert.equal(r.body.amount,6240); });
test('IT-04 delete: unpaid booking is removed',async() => { const b=await create();const r=await request('/api/bookings/'+b.id,{method:'DELETE',cookie:userCookie});assert.equal(r.status,200);assert.equal(await context.repository.getBooking(b.id),null); });
test('IT-05 rule: invalid duration returns field errors',async() => { const r=await request('/api/bookings',{method:'POST',cookie:userCookie,body:{...valid,duration:0}});assert.equal(r.status,400);assert.equal(r.body.code,'VALIDATION');assert.ok(r.body.fields.duration); });
test('IT-06 calculation: public quote is authoritative',async() => { const r=await request('/api/quote?duration=8');assert.equal(r.body.amount,11520);assert.equal(r.body.rateType,'fixed'); });
test('IT-07 report: admin receives summary',async() => { const r=await request('/api/admin/summary',{cookie:adminCookie});assert.equal(r.status,200);assert.ok(r.body.total>0); });
test('IT-08 missing: 404 has a stable code',async() => { const r=await request('/api/bookings/missing',{cookie:userCookie});assert.equal(r.status,404);assert.equal(r.body.code,'BOOKING_NOT_FOUND'); });
test('IT-09 technical failure: public error hides internal details',async() => { const original=context.repository.listBookings;context.repository.listBookings=async()=>{throw new Error('SQL Server password=private');};try { const r=await request('/api/bookings',{cookie:userCookie});assert.equal(r.status,500);assert.equal(r.body.code,'INTERNAL_ERROR');assert.ok(!JSON.stringify(r.body).includes('private'));assert.ok(context.logger.list().some(e=>e.type==='technical.error')); } finally {context.repository.listBookings=original;} });
test('IT-10 logging: admin journal contains created operations',async() => { const r=await request('/api/admin/events',{cookie:adminCookie});assert.equal(r.status,200);assert.ok(r.body.some(e=>e.type==='booking.created')); });
test('IT-11 payment and receipt: price tampering is ignored',async() => { const b=await create();const r=await request('/api/bookings/'+b.id+'/pay',{method:'POST',cookie:userCookie,body:{...payRequest(),amount:1}});assert.equal(r.status,200);assert.equal(r.body.payment.amount,4800);const receipt=await request('/api/bookings/'+b.id+'/receipt',{cookie:userCookie});assert.equal(receipt.body.payment.id,r.body.payment.id); });
test('IT-12 idempotency: concurrent replay creates one charge',async() => { const b=await create();const body=payRequest();const results=await Promise.all([request('/api/bookings/'+b.id+'/pay',{method:'POST',cookie:userCookie,body}),request('/api/bookings/'+b.id+'/pay',{method:'POST',cookie:userCookie,body})]);assert.ok(results.every(r=>r.status===200));assert.equal(results[0].body.payment.id,results[1].body.payment.id); });
test('IT-13 cancellation: paid state becomes refunded atomically',async() => { const b=await create();await request('/api/bookings/'+b.id+'/pay',{method:'POST',cookie:userCookie,body:payRequest()});const r=await request('/api/bookings/'+b.id+'/cancel',{method:'POST',cookie:userCookie});assert.equal(r.body.booking.status,'cancelled');assert.equal(r.body.booking.paymentStatus,'refunded'); });
test('IT-14 decline: failure leaves retry possible',async() => { const b=await create();let r=await request('/api/bookings/'+b.id+'/pay',{method:'POST',cookie:userCookie,body:payRequest({scenario:'decline'})});assert.equal(r.status,402);r=await request('/api/bookings/'+b.id+'/pay',{method:'POST',cookie:userCookie,body:payRequest()});assert.equal(r.status,200); });
test('IT-15 gateway unavailable: 503 and booking stays unpaid',async() => { const b=await create();const r=await request('/api/bookings/'+b.id+'/pay',{method:'POST',cookie:userCookie,body:payRequest({scenario:'unavailable'})});assert.equal(r.status,503);assert.equal((await context.repository.getBooking(b.id)).paymentStatus,'unpaid'); });
test('IT-16 privacy: another customer cannot pay or see receipt',async() => { const b=await create();for(const suffix of ['', '/receipt']) assert.equal((await request('/api/bookings/'+b.id+suffix,{cookie:otherCookie})).status,404);assert.equal((await request('/api/bookings/'+b.id+'/pay',{method:'POST',cookie:otherCookie,body:payRequest()})).status,404); });
test('IT-17 access: reports require administrator and bookings require login',async() => { assert.equal((await request('/api/admin/summary',{cookie:userCookie})).status,403);assert.equal((await request('/api/admin/events')).status,401);assert.equal((await request('/api/bookings')).status,401); });
test('IT-18 malformed JSON receives a useful 400 response',async() => { const r=await fetch(base+'/api/bookings',{method:'POST',headers:{Cookie:userCookie,'Content-Type':'application/json'},body:'{bad'});assert.equal(r.status,400);assert.equal((await r.json()).code,'INVALID_JSON'); });
test('IT-19 capacity endpoint works without disclosing customer data',async() => { const r=await request('/api/availability?date=2035-05-20&time=12:00&duration=2');assert.equal(r.status,200);assert.ok(Number.isInteger(r.body.available));assert.ok(!JSON.stringify(r.body).includes(valid.phone)); });
test('IT-20 cross-origin modifications are rejected',async() => { const r=await request('/api/bookings',{method:'POST',cookie:userCookie,body:valid,headers:{Origin:'https://other.example'}});assert.equal(r.status,403); });
test('IT-21 recovery: code is single-use and old sessions are revoked',async() => { const reg=await request('/api/auth/register',{method:'POST',body:person('recoverme')});const body={login:'recoverme',code:reg.body.recoveryCode,password:'NewPassword123',passwordConfirm:'NewPassword123'};assert.equal((await request('/api/auth/reset-password',{method:'POST',body})).status,200);assert.equal((await request('/api/auth/me',{cookie:reg.cookie})).body.user,null);assert.equal((await request('/api/auth/reset-password',{method:'POST',body})).status,400); });
test('IT-22 dependency boundary: server code is not served as a static asset',async() => { const r=await fetch(base+'/business/payment-service.js');assert.equal(r.status,404); });
