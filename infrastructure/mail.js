'use strict';
const fs = require('fs');
const path = require('path');
const {parseEnv} = require('util');
const {execFile} = require('child_process');
const os = require('os');

function readMailSettings(env = process.env) {
  let shared = {};
  const home = env.QADAM_DATA_DIR || path.join(env.LOCALAPPDATA || '', 'QADAM');
  for (const name of ['.env', '.env.local']) {
    try { Object.assign(shared, parseEnv(fs.readFileSync(path.join(home, name), 'utf8'))); }
    catch (error) { if (error.code !== 'ENOENT') throw new Error('Не удалось прочитать локальные настройки почты Qadam.'); }
  }
  const value = name => env['RELAXCAPS_SMTP_' + name] || env['QADAM_SMTP_' + name] || shared['QADAM_SMTP_' + name] || '';
  return {host:value('HOST'), port:Number(value('PORT') || 465), user:value('USER'), password:value('PASSWORD'), from:value('FROM'), fromName:value('FROM_NAME') || 'Служба аккаунтов'};
}

function createMailer({settings, transport} = {}) {
  let config;
  try { config = settings || readMailSettings(); } catch { config = {}; }
  const configured = Boolean(config.host && config.user && config.password && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(config.from || '') && [465,587].includes(config.port));
  const client = transport || (configured ? {sendMail(message) {
    return new Promise((resolve,reject) => {
      const candidates = [process.env.RELAXCAPS_PYTHON,path.join(os.homedir(),'Documents','GitHub','QADAM','.venv','Scripts','python.exe'),path.join(os.homedir(),'.venv','Scripts','python.exe')];
      const python = candidates.find(file => file && fs.existsSync(file)) || 'python';
      const child = execFile(python,[path.join(__dirname,'send-mail.py')],{timeout:30000,windowsHide:true,encoding:'utf8'},error => error ? reject(new Error('MAIL_DELIVERY_FAILED')) : resolve({accepted:[message.to]}));
      child.stdin.on('error',() => {});
      child.stdin.end(JSON.stringify({config,message}));
    });
  }} : null);
  return {
    configured:Boolean(client),
    async sendRecovery({email,code,lang='ru'}) {
      if (!client) throw new Error('MAIL_NOT_CONFIGURED');
      const kk=lang==='kk';
      const title=kk?'Құпиясөзді қалпына келтіру':'Восстановление пароля';
      const greeting=kk?'Демалысқа қайта оралайық':'Вернём доступ к отдыху';
      const intro=kk?'Бір реттік қалпына келтіру кодыңыз:':'Ваш одноразовый код восстановления:';
      const instruction=kk?'Кодты «Құпиясөзді ұмыттыңыз ба?» бетіне енгізіп, жаңа құпиясөз орнатыңыз. Код 10 минут жарамды және бір рет қолданылады. Кодты ешкімге айтпаңыз.':'Введите код на странице «Забыли пароль?» и задайте новый пароль. Код действует 10 минут и используется один раз. Никому не сообщайте код.';
      const notice=kk?'Құпиясөзді өзгертуді сұратпасаңыз, бұл хатты елемеңіз. Құпиясөзіңіз өзгеріссіз қалады.':'Если вы не запрашивали смену пароля, проигнорируйте письмо. Ваш пароль остаётся прежним.';
      const info = await client.sendMail({from:{name:config.fromName || 'Служба аккаунтов',address:config.from}, to:email,
        subject:'RelaxCaps — '+title,
        text:`${intro}\n\n${code}\n\n${instruction}\n\n${notice}`,
        html:`<div lang="${kk?'kk':'ru'}" style="font-family:Arial,sans-serif;background:#edf2f5;padding:32px;color:#182f42"><div style="max-width:480px;margin:auto;background:white;padding:32px;border-radius:7px"><p style="color:#234b68;font-weight:bold;letter-spacing:2px">RELAXCAPS</p><h1 style="font-size:26px">${greeting}</h1><p>${intro}</p><p style="font-family:monospace;font-size:32px;font-weight:bold;letter-spacing:5px;padding:20px;background:#edf3e5;border-radius:5px;word-break:break-all">${code}</p><p style="line-height:1.7">${instruction}</p><p style="color:#778996;line-height:1.7">${notice}</p></div></div>`});
      if (!info.accepted?.length) throw new Error('MAIL_REJECTED');
    }
  };
}
module.exports = {createMailer,readMailSettings};
