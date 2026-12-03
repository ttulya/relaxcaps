'use strict';
const {createApplication} = require('./app');
const {query} = require('./infrastructure/sql-client');
const {validateAccount} = require('./business/account-validation');
const storage = process.argv.includes('--memory') ? 'memory' : process.env.RELAXCAPS_STORAGE || 'sql';
const application = createApplication({storage, demoAccounts:storage === 'memory',
  capacity:Number(process.env.RELAXCAPS_CAPACITY || 6), rate:Number(process.env.RELAXCAPS_USD_KZT || 480),
  logSink:event => console.log(JSON.stringify(event))});
if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  application.initialize().then(() => {
    const server = application.app.listen(port,'127.0.0.1',() => {
      console.log(`RelaxCaps: http://localhost:${port} | Данные: ${storage} | Оплата: учебная`);
      if (storage === 'memory') console.log('Администратор: admin / admin123. Пользователь: demo_guest / RelaxDemo2026.');
    });
    server.on('error',error => { console.error('Не удалось запустить сервер:',error.message); process.exitCode = 1; });
  }).catch(error => { console.error('Ошибка подготовки приложения:',error.message); process.exitCode = 1; });
}
module.exports = {...application,query,validateAccount,createApplication};
