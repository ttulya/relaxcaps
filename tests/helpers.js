'use strict';
const {createApplication} = require('../app');
const actor = Object.freeze({id:1,isAdmin:false});
const admin = Object.freeze({id:2,isAdmin:true});
const other = Object.freeze({id:3,isAdmin:false});
const valid = Object.freeze({name:'Тестовый Гость',phone:'77001234567',date:'2035-05-20',time:'12:00',duration:2});
function fixture(options = {}) {
  let instant = new Date('2035-05-19T06:00:00Z');
  const clock = {now:() => new Date(instant)};
  const context = createApplication({storage:'memory',clock,...options});
  return {...context,advance:value => { instant = new Date(value); }};
}
const payRequest = (overrides = {}) => ({method:'card',scenario:'success',acceptedDemo:true,idempotencyKey:require('crypto').randomUUID(),...overrides});
module.exports = {fixture,actor,admin,other,valid,payRequest};
