'use strict';
const {test,before,after} = require('node:test');
const assert = require('node:assert/strict');
const {fixture,valid,payRequest} = require('../helpers');
let context,server,base,adminCookie,userCookie;
async function request(route,{cookie,body,method='GET'}={}){
 const response=await fetch(base+route,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 const value=await response.text();return {status:response.status,text:value,headers:response.headers,cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
before(async()=>{
 context=fixture();await context.initialize();server=context.app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${server.address().port}`;
 const data={firstName:'Тест',lastName:'Отчёт',phone:'77001234567',login:'report_user',password:'ReportPassword123'};
 userCookie=(await request('/api/auth/register',{method:'POST',body:data})).cookie;
 await context.createAccount({...data,login:'report_admin'},true);
 adminCookie=(await request('/api/auth/login',{method:'POST',body:{login:'report_admin',password:data.password}})).cookie;
 const first=JSON.parse((await request('/api/bookings',{method:'POST',cookie:userCookie,body:valid})).text);
 await request(`/api/bookings/${first.id}/pay`,{method:'POST',cookie:userCookie,body:payRequest()});
 await request('/api/bookings',{method:'POST',cookie:userCookie,body:{...valid,date:'2035-05-21',duration:3}});
});
after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
test('Report export is limited to administrators',async()=>{
 assert.equal((await request('/api/admin/report')).status,401);
 assert.equal((await request('/api/admin/report',{cookie:userCookie})).status,403);
});
test('CSV report uses period filters, Cyrillic, prices, and an attachment filename',async()=>{
 const result=await request('/api/admin/report?from=2035-05-20&to=2035-05-20&lang=kk',{cookie:adminCookie});
 assert.equal(result.status,200);assert.match(result.headers.get('content-type'),/text\/csv/);assert.match(result.headers.get('content-disposition'),/attachment.*\.csv/);
 assert.ok(result.text.includes('Бронь ID'));assert.ok(result.text.includes('Төленген'));assert.ok(result.text.includes('4800'));assert.ok(result.text.includes('2035-05-20'));assert.ok(!result.text.includes('2035-05-21'));
});
test('Printable report includes summary, selected rows, and PDF print control',async()=>{
 const result=await request('/api/admin/report?format=html&duration=3',{cookie:adminCookie});
 assert.equal(result.status,200);assert.ok(result.text.includes('2035-05-21'));assert.ok(!result.text.includes('2035-05-20'));assert.ok(result.text.includes('window.print()'));assert.ok(result.text.includes('6240'));
 const summary=JSON.parse((await request('/api/admin/summary?duration=3',{cookie:adminCookie})).text);assert.equal(summary.total,1);assert.equal(summary.hours,3);assert.equal(summary.revenue,0);
});
test('Report rejects invalid periods and unsupported output formats',async()=>{
 assert.equal((await request('/api/admin/report?from=2035-05-22&to=2035-05-20',{cookie:adminCookie})).status,400);
 assert.equal((await request('/api/admin/report?format=exe',{cookie:adminCookie})).status,400);
});
