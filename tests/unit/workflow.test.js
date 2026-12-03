'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fixture,actor,admin,other,valid,payRequest}=require('../helpers');

test('Workflow: paid session is confirmed and completed after its end',async()=>{
  const f=fixture();const booking=await f.services.bookings.create(actor,valid);
  await f.services.payments.pay(actor,booking.id,payRequest());
  assert.equal((await f.services.bookings.update(admin,booking.id,{status:'processed'})).status,'processed');
  f.advance('2035-05-20T09:00:00Z');
  const completed=await f.services.bookings.update(admin,booking.id,{status:'done'});
  assert.equal(completed.status,'done');assert.equal(completed.paymentStatus,'paid');
});
test('Workflow: owner list excludes other customer bookings',async()=>{
  const f=fixture();await f.services.bookings.create(actor,valid);await f.services.bookings.create(other,valid);
  assert.equal((await f.services.bookings.list(actor)).length,1);assert.equal((await f.services.bookings.list(admin)).length,2);
});
test('Workflow: payment key cannot be reused for another booking',async()=>{
  const f=fixture();const first=await f.services.bookings.create(actor,valid),second=await f.services.bookings.create(actor,valid);
  const input=payRequest();await f.services.payments.pay(actor,first.id,input);
  await assert.rejects(f.services.payments.pay(actor,second.id,input),{code:'KEY_CONFLICT'});
  assert.equal((await f.repository.getBooking(second.id)).paymentStatus,'unpaid');
});
test('Workflow: changing an interval checks capacity before writing',async()=>{
  const f=fixture({capacity:1});await f.services.bookings.create(actor,valid);
  const second=await f.services.bookings.create(other,{...valid,time:'15:00'});
  await assert.rejects(f.services.bookings.update(other,second.id,{time:'13:00'}),{code:'NO_CAPACITY'});
  assert.equal((await f.repository.getBooking(second.id)).time,'15:00');
});
