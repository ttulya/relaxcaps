'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {renderReport,sessionEnd}=require('../../infrastructure/report-export');
const booking={id:'test',name:'=HYPERLINK("https://example.test")',phone:'+77001234567',date:'2035-05-20',time:'23:30',duration:3,capsuleId:'RC-01',amount:6240,status:'new',paymentStatus:'unpaid'};
const report={bookings:[booking],summary:{total:1,hours:3,revenue:0,refunded:0},filters:{}};
test('CSV report neutralizes spreadsheet formulas and escapes quotes',()=>{const csv=renderReport(report);assert.ok(csv.includes("'="));assert.ok(csv.includes("'+7700"));assert.ok(csv.includes('""https://example.test""'));});
test('HTML report escapes stored text',()=>{const html=renderReport({...report,bookings:[{...booking,name:'<img src=x onerror=alert(1)>'}]},{format:'html'});assert.ok(!html.includes('<img'));assert.ok(html.includes('&lt;img'));});
test('Session end crosses midnight in the venue time zone',()=>{assert.equal(sessionEnd(booking),'2035-05-21 02:30');});
