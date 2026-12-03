'use strict';
const express = require('express');
const path = require('path');
const {randomUUID} = require('crypto');
const {BusinessError, fail} = require('./business/errors');
const {assertContract} = require('./business/contracts');
const {PricingService} = require('./business/pricing-service');
const {AvailabilityService} = require('./business/availability-service');
const {BookingService} = require('./business/booking-service');
const {PaymentService} = require('./business/payment-service');
const {ReportService} = require('./business/report-service');
const {MemoryRepository} = require('./infrastructure/memory-repository');
const {SqlRepository} = require('./infrastructure/sql-repository');
const {OperationLock} = require('./infrastructure/operation-lock');
const {EventLogger} = require('./infrastructure/event-logger');
const {DemoPaymentGateway} = require('./infrastructure/demo-payment-gateway');
const {createMailer} = require('./infrastructure/mail');
const {installEmailRecovery} = require('./business/email-recovery');
const {renderReport} = require('./infrastructure/report-export');
const {receiptPdf,stayCertificatePdf} = require('./infrastructure/pdf-documents');
const {TravelDocumentService} = require('./business/travel-document-service');
const {installSupport}=require('./business/support-service');
const {MemorySupportRepository,SqlSupportRepository}=require('./infrastructure/support-repository');

function createApplication(options = {}) {
  const storage = options.storage || 'sql';
  if (!['sql','memory'].includes(storage)) throw new TypeError('Storage must be sql or memory');
  const clock = assertContract(options.clock || {now:() => new Date()}, 'IClock');
  const logger = assertContract(options.logger || new EventLogger({clock, sink:options.logSink}), 'IEventLogger');
  const repository = assertContract(options.repository || (storage === 'memory' ? new MemoryRepository() : new SqlRepository()), 'IRepository');
  const lock = assertContract(options.lock || new OperationLock(), 'IOperationLock');
  const gateway = assertContract(options.gateway || new DemoPaymentGateway(), 'IPaymentGateway');
  const auth = assertContract(options.auth || (storage === 'memory'
    ? require('./infrastructure/memory-auth')({clock,logger,demoAccounts:options.demoAccounts})
    : require('./infrastructure/sql-auth')({logger})), 'IAuthProvider');
  const pricing = new PricingService({rate:options.rate ?? 480});
  const availability = new AvailabilityService({repository,pricing,capacity:options.capacity ?? 6});
  const bookings = new BookingService({repository,pricing,availability,logger,clock,lock});
  const payments = new PaymentService({repository,bookingService:bookings,pricing,gateway,logger,clock,lock});
  const reports = new ReportService({repository,logger,availability});
  const travelDocuments = new TravelDocumentService({bookings,payments,clock});
  const app = express();
  app.disable('x-powered-by');
  app.use((req,res,next) => {
    req.requestId = randomUUID();
    res.set({'X-Request-Id':req.requestId,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'});
    next();
  });
  app.use(express.json({limit:'16kb'}));
  app.use((req,res,next) => {
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && req.headers.origin && req.headers.origin !== `${req.protocol}://${req.headers.host}`)
      fail('INVALID_ORIGIN','Недопустимый источник запроса.',403);
    if (req.path.startsWith('/api/') && req.body !== undefined && (req.body === null || typeof req.body !== 'object' || Array.isArray(req.body)))
      fail('INVALID_BODY','Передайте объект с параметрами запроса.');
    next();
  });
  app.get('/api/health',(req,res) => res.json({ok:true,storage,paymentMode:'demo'}));
  app.get('/api/config',(req,res) => res.json({storage,paymentMode:'demo',demoAccounts:Boolean(options.demoAccounts && storage === 'memory'),timeZone:'Asia/Qyzylorda'}));
  app.get('/api/tariffs',(req,res) => res.json(pricing.catalog()));
  app.get('/api/quote',(req,res) => res.json(pricing.quote(req.query.duration)));
  app.get('/api/availability',async(req,res) => res.json(await availability.check(req.query)));
  app.use(auth.middleware());
  app.use(auth.router());
  const emailRecovery = installEmailRecovery({app,auth,clock,logger,mailer:options.mailer || createMailer()});
  const supportRepository=options.supportRepository||(storage==='sql'?new SqlSupportRepository():new MemorySupportRepository());
  const support=installSupport({app,repository:supportRepository,clock,logger});
  const requireUser = (req,res,next) => { bookings.authorize(req.user); next(); };
  app.get('/api/bookings',requireUser,async(req,res) => res.json(await bookings.list(req.user)));
  app.post('/api/bookings',requireUser,async(req,res) => res.status(201).json(await bookings.create(req.user,req.body || {})));
  app.get('/api/bookings/:id',requireUser,async(req,res) => res.json(await bookings.get(req.user,req.params.id)));
  app.patch('/api/bookings/:id',requireUser,async(req,res) => res.json(await bookings.update(req.user,req.params.id,req.body || {})));
  app.delete('/api/bookings/:id',requireUser,async(req,res) => res.json(await bookings.remove(req.user,req.params.id)));
  app.post('/api/bookings/:id/pay',requireUser,async(req,res) => res.json(await payments.pay(req.user,req.params.id,req.body || {})));
  app.get('/api/bookings/:id/receipt',requireUser,async(req,res) => res.json(await payments.receipt(req.user,req.params.id)));
  app.get('/api/bookings/:id/receipt.pdf',requireUser,async(req,res) => {
    const receipt=await payments.receipt(req.user,req.params.id);
    const bytes=await receiptPdf(receipt,{lang:req.query.lang==='kk'?'kk':'ru',now:clock.now()});
    res.set({'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="RelaxCaps-receipt-${receipt.payment.id}.pdf"`}).send(bytes);
  });
  app.post('/api/admin/bookings/:id/travel-document',async(req,res)=>{
    const data=await travelDocuments.prepare(req.user,req.params.id,req.body||{});
    const bytes=await stayCertificatePdf(data,{lang:req.body?.lang==='kk'?'kk':'ru',now:clock.now()});
    res.set({'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="RelaxCaps-stay-${data.booking.id}.pdf"`}).send(bytes);
    logger.record('document.stay.generated',{bookingId:data.booking.id,userId:req.user.id});
  });
  app.post('/api/bookings/:id/cancel',requireUser,async(req,res) => res.json(await payments.cancel(req.user,req.params.id)));
  app.get('/api/admin/summary',async(req,res) => res.json(await reports.summary(req.user,req.query)));
  app.get('/api/admin/events',(req,res) => res.json(reports.events(req.user)));
  app.get('/api/admin/report',async(req,res) => {
    const format = req.query.format || 'csv';
    if (!['csv','html'].includes(format)) fail('INVALID_REPORT_FORMAT','Выберите CSV или HTML.');
    const data = await reports.report(req.user,req.query);
    const filename = `RelaxCaps-report-${clock.now().toISOString().slice(0,10)}.${format}`;
    res.set({'Content-Disposition':`attachment; filename="${filename}"`,'Content-Type':format==='csv'?'text/csv; charset=utf-8':'text/html; charset=utf-8'});
    res.send(renderReport(data,{format,lang:req.query.lang,now:clock.now()}));
  });
  app.get('/',(req,res) => res.sendFile(path.join(__dirname,'index.html')));
  for (const file of ['index.html','booking.html','capsule.html','support.html','profile.html','reviews.html','contact.html','db-test.html'])
    app.get('/'+file,(req,res) => res.sendFile(path.join(__dirname,file)));
  app.get('/admin.html',(req,res) => req.user?.isAdmin ? res.sendFile(path.join(__dirname,'admin.html')) : res.redirect('/profile.html?mode=login&next=admin'));
  for (const file of ['api.js','validation.js','data-utils.js','styles.css'])
    app.get('/'+file,(req,res) => res.sendFile(path.join(__dirname,file)));
  for (const directory of ['components','styles','pages'])
    app.use('/'+directory,express.static(path.join(__dirname,directory),{index:false,dotfiles:'deny'}));
  app.use('/api',(req,res) => res.status(404).json({error:'Такой запрос API не найден.',code:'API_NOT_FOUND',requestId:req.requestId}));
  app.use((err,req,res,next) => {
    if (res.headersSent) return next(err);
    const known = err instanceof BusinessError || Number.isInteger(err.status) && err.status >= 400 && err.status < 500;
    const status = known ? err.status : 500;
    const code = err.type === 'entity.parse.failed' ? 'INVALID_JSON' : err.code || (known ? 'REQUEST_REJECTED' : 'INTERNAL_ERROR');
    logger.record(known ? 'request.rejected' : 'technical.error',{requestId:req.requestId, code, method:req.method, path:req.path});
    res.status(status).json({error:err.type === 'entity.parse.failed' ? 'Некорректный JSON в запросе.' : known ? err.message : 'Не удалось выполнить операцию. Повторите попытку или обратитесь к администратору.',
      code:known ? code : 'INTERNAL_ERROR', fields:known ? err.fields : undefined, requestId:req.requestId});
  });
  async function initialize() { await auth.initialize(); await repository.initialize(); await supportRepository.initialize(); logger.record('application.started'); }
  return {app,initialize,createAccount:auth.createAccount,services:{bookings,payments,pricing,availability,reports,emailRecovery,travelDocuments,support},repository,supportRepository,logger,clock,auth};
}
module.exports = {createApplication};
