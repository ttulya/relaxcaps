'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {validatePassword}=require('../../credentials');
const {createMailer}=require('../../infrastructure/mail');
test('Password validation accepts Kazakh letters and still requires digits',()=>{
 assert.equal(validatePassword('ӘҒҚҢӨҰҮҺІ123'),null);
 assert.ok(validatePassword('ӘҒҚҢӨҰҮҺІ'));
 assert.ok(validatePassword('123456789'));
});
test('Recovery email follows the selected interface language without sending mail',async()=>{
 const sent=[];const mailer=createMailer({settings:{from:'sender@example.test'},transport:{sendMail:async message=>{sent.push(message);return {accepted:[message.to]};}}});
 await mailer.sendRecovery({email:'owner@example.test',code:'012345',lang:'kk'});
 assert.equal(sent[0].from.name,'Служба аккаунтов');
 assert.match(sent[0].subject,/RelaxCaps.*Құпиясөз/);assert.match(sent[0].text,/10 минут/);assert.match(sent[0].html,/lang="kk"/);
 assert.match(sent[0].text,/012345/);
 await mailer.sendRecovery({email:'owner@example.test',code:'012345',lang:'ru'});
 assert.match(sent[1].subject,/Восстановление/);assert.match(sent[1].html,/lang="ru"/);
});
