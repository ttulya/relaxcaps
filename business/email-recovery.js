'use strict';
const {randomBytes,randomInt,createHash,scrypt} = require('crypto');
const {promisify} = require('util');
const {hashPassword,validatePassword} = require('../credentials');
const {fail} = require('./errors');
const normalizeEmail = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = value => typeof value === 'string' && value.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
const digest = value => createHash('sha256').update(value).digest('hex');
const derive = promisify(scrypt);
const codeDigest = async (code,salt) => salt ? (await derive(code,salt,32)).toString('hex') : digest(code);
const message = 'Если аккаунт с этой почтой существует, мы отправим код восстановления. Проверьте «Входящие» и «Спам».';

function installEmailRecovery({app,auth,mailer,clock,logger}) {
  const windows = new Map();
  function throttle(key, count, duration) {
    const now = clock.now().getTime();
    if (windows.size > 10000) for (const [key,value] of windows) if (value.until <= now) windows.delete(key);
    let entry = windows.get(key);
    if (!entry || entry.until <= now) windows.set(key, entry = {count:0,until:now+duration});
    if (++entry.count > count) fail('RATE_LIMIT','Слишком много попыток. Повторите позднее.',429);
  }
  app.post('/api/auth/forgot-password',async(req,res) => {
    const email = normalizeEmail(req.body?.email);
    if (!validEmail(email)) fail('EMAIL_INVALID','Введите корректный адрес электронной почты.');
    throttle('request-ip:'+req.ip,10,15*60000);
    throttle('request-email:'+digest(email),1,60000);
    if (!mailer.configured) fail('MAIL_UNAVAILABLE','Отправка писем пока не настроена. Используйте резервный код или обратитесь к администратору.',503);
    // Always acknowledge the request the same way, regardless of account existence.
    // Delivery is detached so SMTP timing cannot disclose registered addresses.
    const delivery = (async() => {
      const user = await auth.findByEmail(email);
      if (!user) return;
      const code = String(randomInt(0,1000000)).padStart(6,'0');
      const salt = randomBytes(16).toString('hex');
      const codeHash = await codeDigest(code,salt);
      await auth.saveEmailRecovery(user.id,email,codeHash,new Date(clock.now().getTime()+10*60000),salt);
      try { await mailer.sendRecovery({email,code,lang:req.body?.lang==='kk'?'kk':'ru'}); logger.record('recovery.email.accepted',{userId:user.id}); }
      catch { await auth.revokeEmailRecovery(user.id,codeHash); throw new Error('MAIL_DELIVERY_FAILED'); }
    })();
    pending.add(delivery);
    delivery.catch(() => logger.record('recovery.email.failed')).finally(() => pending.delete(delivery));
    res.json({ok:true,message,retryAfter:60});
  });
  app.post('/api/auth/reset-email-password',async(req,res) => {
    const email = normalizeEmail(req.body?.email);
    throttle('reset-ip:'+req.ip,8,15*60000);
    throttle('reset-email:'+digest(email),8,15*60000);
    const error = validatePassword(req.body?.password);
    if (error) fail('PASSWORD_INVALID',error);
    if (req.body.password !== req.body.passwordConfirm) fail('PASSWORD_MISMATCH','Пароли не совпадают.');
    const secret = typeof req.body?.code === 'string' && req.body.code.length <= 80 ? req.body.code.replace(/[\s-]/g,'').toLowerCase() : '';
    const invalid = 'Неверный, просроченный или уже использованный код. Запросите новое письмо.';
    if (!validEmail(email) || !/^(?:[0-9]{6}|[a-f0-9]{32})$/.test(secret)) fail('RECOVERY_CODE',invalid);
    const challenge = await auth.getEmailRecovery(email);
    const codeHash = await codeDigest(secret,challenge?.salt);
    const next = await hashPassword(req.body.password);
    if (!await auth.consumeEmailRecovery(email,codeHash,next,clock.now())) fail('RECOVERY_CODE',invalid);
    res.clearCookie('relaxcaps_session',{path:'/'}).json({ok:true,message:'Пароль изменён. Войдите с новым паролем.'});
  });
  app.patch('/api/auth/email',async(req,res) => {
    if (!req.user) fail('AUTH_REQUIRED','Сначала войдите в аккаунт.',401);
    throttle('email-update:'+req.user.id,5,15*60000);
    const email = normalizeEmail(req.body?.email);
    if (!validEmail(email)) fail('EMAIL_INVALID','Введите корректный адрес электронной почты.');
    const user = await auth.updateEmail(req.user.id,email,req.body?.password);
    res.json({user,message:'Почта для восстановления сохранена.'});
  });
  const pending = new Set();
  return {waitForDelivery:() => Promise.allSettled([...pending])};
}
module.exports = {installEmailRecovery,normalizeEmail,validEmail};
