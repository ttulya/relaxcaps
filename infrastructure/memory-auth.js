'use strict';
const express = require('express');
const {randomBytes, createHash} = require('crypto');
const {hashPassword, verifyPassword, validatePassword} = require('../credentials');
const {validateAccount} = require('../business/account-validation');
const {fail} = require('../business/errors');
const {validateIdentityConfirmation}=require('../business/support-service');
const hash = value => createHash('sha256').update(value).digest('hex');
const publicUser = user => Object.fromEntries(['id','firstName','lastName','phone','login','email','isAdmin'].map(key => [key, user[key]]));

module.exports = function createMemoryAuth({clock, logger, demoAccounts = false}) {
  const users = new Map(), sessions = new Map(), codes = new Map(), emailCodes = new Map(), attempts = new Map();
  let nextId = 1;
  async function createAccount(data = {}, isAdmin = false) {
    const error = validateAccount(data);
    if (error) fail('ACCOUNT_VALIDATION', error);
    const credentials = await hashPassword(data.password);
    // Check after password hashing as two concurrent registrations may race.
    if ([...users.values()].some(user => user.login.toLowerCase() === data.login.toLowerCase())) fail('DUPLICATE_LOGIN', 'Этот логин уже занят.', 409);
    const email = data.email?.trim().toLowerCase() || null;
    if (email && [...users.values()].some(user => user.email === email)) fail('DUPLICATE_EMAIL','Эта почта уже привязана к другому аккаунту.',409);
    const user = {id:nextId++, firstName:data.firstName.trim(), lastName:data.lastName.trim(), phone:data.phone, login:data.login, email, isAdmin, ...credentials};
    users.set(user.id, user);
    return publicUser(user);
  }
  async function initialize() {
    if (demoAccounts && !users.size) {
      await createAccount({firstName:'Демо',lastName:'Администратор',phone:'77000000001',login:'admin',password:'admin123'}, true);
      await createAccount({firstName:'Демо',lastName:'Гость',phone:'77000000002',login:'demo_guest',password:'RelaxDemo2026'});
    }
  }
  function middleware() {
    return (req, res, next) => {
      const token = (req.headers.cookie || '').split(';').map(value => value.trim()).find(value => value.startsWith('relaxcaps_session='))?.slice(18);
      const session = token ? sessions.get(hash(token)) : null;
      if (session && session.expires > clock.now().getTime() && users.has(session.userId)) { req.user = publicUser(users.get(session.userId)); req.sessionToken = token; }
      next();
    };
  }
  function createSession(user, res) {
    const token = randomBytes(32).toString('hex');
    sessions.set(hash(token), {userId:user.id, expires:clock.now().getTime() + 8 * 3600000});
    res.cookie('relaxcaps_session',token,{httpOnly:true,sameSite:'strict',maxAge:8*3600000,path:'/'});
  }
  function requireUser(req, res, next) { if (!req.user) fail('AUTH_REQUIRED','Сначала войдите в аккаунт.',401); next(); }
  function limit(req, res, next) {
    const key = `${req.path}:${req.ip}`, now = clock.now().getTime();
    let entry = attempts.get(key);
    if (!entry || now - entry.start >= 60000) attempts.set(key, entry = {start:now, count:0});
    if (++entry.count > 10) fail('RATE_LIMIT','Слишком много попыток. Подождите минуту.',429);
    next();
  }
  function issue(userId, temporary = false) {
    const secret = randomBytes(16).toString('hex');
    const expires = temporary ? clock.now().getTime() + 1800000 : null;
    codes.set(userId, {hash:hash(secret), expires});
    return {code:secret.toUpperCase().match(/.{8}/g).join('-'), expiresAt:expires ? new Date(expires).toISOString() : null};
  }
  function router() {
    const routes = express.Router();
    routes.get('/api/auth/me',(req,res) => res.json({user:req.user || null}));
    routes.post('/api/auth/register',limit,async(req,res) => {
      const user = await createAccount(req.body);
      const recoveryCode = issue(user.id).code;
      createSession(user,res);
      logger.record('account.created',{userId:user.id});
      res.status(201).json({user,recoveryCode});
    });
    routes.post('/api/auth/login',limit,async(req,res) => {
      const {login,password} = req.body || {};
      const user = typeof login === 'string' ? [...users.values()].find(item => item.login === login) : null;
      if (!await verifyPassword(password,user)) fail('INVALID_CREDENTIALS','Неверный логин или пароль.',401);
      createSession(user,res); logger.record('account.login',{userId:user.id});
      res.json({user:publicUser(user)});
    });
    routes.post('/api/auth/logout',(req,res) => {
      if (req.sessionToken) sessions.delete(hash(req.sessionToken));
      res.clearCookie('relaxcaps_session',{path:'/'}).json({ok:true});
    });
    routes.post('/api/auth/recovery-code',requireUser,limit,async(req,res) => {
      if (!await verifyPassword(req.body?.password,users.get(req.user.id))) fail('INVALID_PASSWORD','Текущий пароль указан неверно.');
      res.json({...issue(req.user.id),login:req.user.login});
    });
    routes.post('/api/admin/recovery-code',requireUser,limit,async(req,res) => {
      if (!req.user.isAdmin) fail('ADMIN_REQUIRED','Доступ только для администратора.',403);
      validateIdentityConfirmation(req.body);
      if (!await verifyPassword(req.body?.password,users.get(req.user.id))) fail('INVALID_PASSWORD','Пароль администратора указан неверно.');
      const login = typeof req.body?.login === 'string' ? req.body.login.trim() : '';
      const customer = [...users.values()].find(item => item.login === login);
      if (!customer) fail('USER_NOT_FOUND','Пользователь с таким логином не найден.',404);
      if (customer.isAdmin) fail('ADMIN_RECOVERY','Администратор создаёт свой резервный код в личном кабинете.');
      logger.record('recovery.admin.issued',{userId:customer.id});
      res.json({...issue(customer.id,true),login});
    });
    routes.post('/api/auth/reset-password',limit,async(req,res) => {
      const {login,code,password,passwordConfirm,source} = req.body || {};
      const error = validatePassword(password);
      if (error) fail('PASSWORD_VALIDATION',error);
      if (password !== passwordConfirm) fail('PASSWORD_MISMATCH','Пароли не совпадают.');
      const user = typeof login === 'string' ? [...users.values()].find(item => item.login === login.trim()) : null;
      const secret = typeof code === 'string' ? code.replace(/[\s-]/g,'').toLowerCase() : '';
      const expected = user ? codes.get(user.id) : null;
      const valid = () => expected && codes.get(user.id) === expected && expected.hash === hash(secret) && (source!=='admin'||expected.expires!==null) && (source!=='backup'||expected.expires===null) && (expected.expires === null || expected.expires > clock.now().getTime());
      if (!/^[a-f0-9]{32}$/.test(secret) || !valid()) fail('RECOVERY_CODE','Неверный, просроченный или уже использованный код восстановления.');
      const next = await hashPassword(password);
      if (!valid()) fail('RECOVERY_CODE','Код уже использован.');
      Object.assign(user,next); codes.delete(user.id); emailCodes.delete(user.id);
      for (const [token,session] of sessions) if (session.userId === user.id) sessions.delete(token);
      res.clearCookie('relaxcaps_session',{path:'/'}).json({ok:true,message:'Пароль изменён. Войдите с новым паролем.'});
    });
    return routes;
  }
  async function findByEmail(email) { const user = [...users.values()].find(user => user.email === email); return user ? publicUser(user) : null; }
  async function saveEmailRecovery(userId,email,codeHash,expires,salt=null) { if (users.get(userId)?.email === email) emailCodes.set(userId,{email,hash:codeHash,expires:expires.getTime(),salt,attempts:5}); }
  async function getEmailRecovery(email) {
    const user = [...users.values()].find(user => user.email === email);
    const code = user && emailCodes.get(user.id);
    return code ? {salt:code.salt} : null;
  }
  async function revokeEmailRecovery(userId,codeHash) { if (emailCodes.get(userId)?.hash === codeHash) emailCodes.delete(userId); }
  async function consumeEmailRecovery(email,codeHash,next,now) {
    const user = [...users.values()].find(user => user.email === email);
    const code = user && emailCodes.get(user.id);
    if (!code || code.attempts <= 0 || code.email !== email || code.expires <= now.getTime()) return false;
    if (code.hash !== codeHash) { code.attempts--; return false; }
    Object.assign(user,next); emailCodes.delete(user.id); codes.delete(user.id);
    for (const [token,session] of sessions) if (session.userId === user.id) sessions.delete(token);
    return true;
  }
  async function updateEmail(userId,email,password) {
    const user = users.get(userId);
    if (!await verifyPassword(password,user)) fail('INVALID_PASSWORD','Текущий пароль указан неверно.');
    if ([...users.values()].some(item => item.id !== userId && item.email === email)) fail('DUPLICATE_EMAIL','Эта почта уже привязана к другому аккаунту.',409);
    user.email = email; emailCodes.delete(userId); return publicUser(user);
  }
  return {initialize,middleware,router,createAccount,findByEmail,saveEmailRecovery,getEmailRecovery,revokeEmailRecovery,consumeEmailRecovery,updateEmail};
};
