'use strict';
const {test,before,after}=require('node:test');const assert=require('node:assert/strict');
const {fixture,valid,payRequest}=require('../helpers');
let context,server,base,ownerCookie,otherCookie,adminCookie,booking;
async function request(route,{body,method='GET',cookie}={}){
 const response=await fetch(base+route,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined});
 const bytes=Buffer.from(await response.arrayBuffer());return {status:response.status,headers:response.headers,bytes,body:response.headers.get('content-type')?.includes('application/json')?JSON.parse(bytes.toString()):null,cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
before(async()=>{
 context=fixture();await context.initialize();server=context.app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${server.address().port}`;
 const person=login=>({firstName:'Әлия',lastName:'Қасым',phone:'77001234567',login,password:'DocumentPass123'});
 ownerCookie=(await request('/api/auth/register',{method:'POST',body:person('doc_owner')})).cookie;
 otherCookie=(await request('/api/auth/register',{method:'POST',body:person('doc_other')})).cookie;
 await context.createAccount(person('doc_admin'),true);adminCookie=(await request('/api/auth/login',{method:'POST',body:{login:'doc_admin',password:'DocumentPass123'}})).cookie;
 booking=(await request('/api/bookings',{method:'POST',cookie:ownerCookie,body:{...valid,name:'Әлия Қасым'}})).body;
 await request(`/api/bookings/${booking.id}/pay`,{method:'POST',cookie:ownerCookie,body:payRequest()});
});
after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
test('Receipt download is a real PDF and is restricted to owner or admin',async()=>{
 for(const cookie of [ownerCookie,adminCookie]){const r=await request(`/api/bookings/${booking.id}/receipt.pdf?lang=kk`,{cookie});assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/application\/pdf/);assert.match(r.headers.get('content-disposition'),/\.pdf/);assert.equal(r.bytes.subarray(0,5).toString(),'%PDF-');assert.ok(r.bytes.length>10000);}
 assert.equal((await request(`/api/bookings/${booking.id}/receipt.pdf`,{cookie:otherCookie})).status,404);
 assert.equal((await request(`/api/bookings/${booking.id}/receipt.pdf`)).status,401);
});
test('Travel document is admin-only and uses authoritative booking amounts',async()=>{
 const route=`/api/admin/bookings/${booking.id}/travel-document`;
 assert.equal((await request(route,{method:'POST',cookie:ownerCookie,body:{}})).status,403);
 assert.equal((await request(route,{method:'POST',body:{}})).status,401);
 const r=await request(route,{method:'POST',cookie:adminCookie,body:{employer:'ТОО Пример',tripReference:'Приказ № 12',amount:1,lang:'ru'}});
 assert.equal(r.status,200);assert.equal(r.bytes.subarray(0,5).toString(),'%PDF-');
 const data=await context.services.travelDocuments.prepare({id:3,isAdmin:true,login:'doc_admin'},booking.id,{amount:1});assert.equal(data.booking.amount,4800);assert.equal(data.completed,false);
});
test('A completed service is distinguished from a future booking',async()=>{
 const actor={id:3,isAdmin:true,login:'doc_admin'};
 await context.services.bookings.update(actor,booking.id,{status:'processed'});context.advance('2035-05-21T12:00:00Z');await context.services.bookings.update(actor,booking.id,{status:'done'});
 assert.equal((await context.services.travelDocuments.prepare(actor,booking.id)).completed,true);
});
test('Travel documents reject invalid custom fields and cancelled bookings',async()=>{
 const actor={id:3,isAdmin:true};await assert.rejects(context.services.travelDocuments.prepare(actor,booking.id,{employer:'x'.repeat(181)}),{code:'DOCUMENT_VALIDATION'});
 await assert.rejects(context.services.travelDocuments.prepare(actor,booking.id,{tripReference:'Line\nTwo'}),{code:'DOCUMENT_VALIDATION'});
 const stored=await context.repository.getBooking(booking.id);await context.repository.saveBooking({...stored,status:'cancelled'});
 await assert.rejects(context.services.travelDocuments.prepare(actor,booking.id),{code:'DOCUMENT_CANCELLED'});
});
