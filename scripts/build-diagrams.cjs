'use strict';
const fs=require('fs'),path=require('path');
const folder=path.resolve(__dirname,'../docs/architecture');
fs.mkdirSync(folder,{recursive:true});
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function text(x,y,label,{anchor='start',size=14,fill='#233d58',weight=400}={}) {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="${fill}" font-weight="${weight}">${esc(label)}</text>`;
}
function frame(title,width,height,content) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#426887"/></marker></defs><rect width="100%" height="100%" fill="#f7faff"/><g font-family="Arial, sans-serif">${text(36,42,title,{size:23,weight:700})}${content}${text(36,height-20,'RelaxCaps · реализация лабораторной работы · все суммы и платежи учебные',{size:11,fill:'#647b91'})}</g></svg>`;
}
function box(x,y,width,height,title,lines=[],stereotype='component') {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="9" fill="white" stroke="#a8c2d9" stroke-width="1.5"/>`+
    text(x+14,y+21,`«${stereotype}»`,{size:11,fill:'#5c7892'})+text(x+14,y+45,title,{size:15,weight:700})+
    lines.map((line,i)=>text(x+14,y+70+i*22,line,{size:12})).join('');
}
function arrow(x1,y1,x2,y2,label='',dashed=false) {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#426887" stroke-width="1.5" marker-end="url(#arrow)" ${dashed?'stroke-dasharray="6 4"':''}/>`+
    (label?text((x1+x2)/2+8,(y1+y2)/2-7,label,{size:11}):'');
}
function write(name,svg,mermaid) {fs.writeFileSync(path.join(folder,name+'.svg'),svg);fs.writeFileSync(path.join(folder,name+'.mmd'),mermaid+'\n');}

let content=box(35,85,270,145,'Presentation',['HTML · pages/ · components/','BookingForm · PaymentDialog','Профиль · админка'],'component')+
  box(370,85,270,145,'HTTP API',['app.js','DTO · сессии · коды ошибок','Контроль доступа'],'component')+
  box(705,85,425,145,'Business',['BookingService · AvailabilityService','PricingService · PaymentService','ReportService'],'component')+
  box(370,345,330,160,'Contracts',['IRepository · IPaymentGateway','IEventLogger · IClock','IOperationLock · IAuthProvider'],'interface')+
  box(770,345,360,160,'Infrastructure',['MemoryRepository / SqlRepository','DemoPaymentGateway · EventLogger','OperationLock · SQL / MemoryAuth'],'component')+
  arrow(305,155,370,155,'HTTP')+arrow(640,155,705,155,'вызов')+arrow(865,230,650,345,'зависимость',true)+arrow(770,420,700,420,'реализация',true);
write('01-components',frame('UML Component Diagram — архитектура RelaxCaps',1170,570,content),`flowchart LR
 UI[Presentation: pages / components] --> API[app.js: HTTP API]
 API --> B[Business services]
 B -. depends on .-> C[IRepository / IPaymentGateway / IEventLogger / IClock / IOperationLock]
 I[Infrastructure adapters] -. implements .-> C`);

content=box(45,95,320,250,'Booking',['id · userId · capsuleId','name · phone · date · time · duration','status · paymentStatus','amount · usdCents · rate','start() · end() · overlaps()'],'class')+
  box(625,95,365,250,'Payment',['id · bookingId · userId','amount · currency · method · status','idempotencyKey · reference','createdAt · refundedAt','demo = true'],'class')+
  box(45,430,320,170,'Capsule',['id · title','неизменяемая модель'],'class')+
  box(625,430,365,170,'Tariff',['id · title · hours · usdCents','неизменяемая модель','используется PricingService'],'class')+
  arrow(365,210,625,210,'1 → 0..*')+arrow(205,430,205,345,'1 → 0..*')+arrow(625,435,365,335,'цена по тарифам',true);
write('02-classes',frame('UML Class Diagram — модели предметной области',1040,660,content),`classDiagram
 class Booking {
  id
  userId
  capsuleId
  date
  time
  duration
  status
  paymentStatus
  amount
  start()
  end()
  overlaps()
 }
 class Payment {
  id
  bookingId
  amount
  method
  status
  idempotencyKey
  reference
 }
 class Capsule {
  id
  title
 }
 class Tariff {
  id
  title
  hours
  usdCents
 }
 Capsule "1" --> "0..*" Booking
 Booking "1" --> "0..*" Payment
 Booking ..> Tariff : price from packages`);

function sequence(name,title,participants,messages) {
  const width=Math.max(1000,participants.length*245),height=190+messages.length*72;
  const xs=participants.map((_,i)=>125+i*(width-250)/(participants.length-1));
  let markup=participants.map((label,i)=>`<rect x="${xs[i]-105}" y="78" width="210" height="50" rx="6" fill="white" stroke="#a8c2d9"/>${text(xs[i],108,label,{anchor:'middle',size:13,weight:700})}<line x1="${xs[i]}" y1="128" x2="${xs[i]}" y2="${height-60}" stroke="#a8c2d9" stroke-dasharray="5 4"/>`).join('');
  messages.forEach(([from,to,label,reply],i)=>{
    const y=170+i*72;
    if(from===to) markup+=`<path d="M${xs[from]} ${y}h70v28h-70" fill="none" stroke="#426887" marker-end="url(#arrow)"/>`+text(xs[from]+8,y-8,label,{size:11});
    else markup+=arrow(xs[from],y,xs[to],y,'',reply)+text((xs[from]+xs[to])/2,y-11,`${i+1}. ${label}`,{anchor:'middle',size:11});
  });
  const source=['sequenceDiagram',...participants.map((p,i)=>` participant P${i} as ${p}`),...messages.map(([a,b,label,reply])=>` P${a}${reply?'-->>':'->>'}P${b}: ${label}`)].join('\n');
  write(name,frame(title,width,height,markup),source);
}
sequence('03-sequence-create','Sequence — создание бронирования',['BookingForm / API','BookingService','Pricing / Availability','IRepository','IEventLogger'],[
 [0,1,'create(actor, input)'],[1,2,'quote(duration), allocate(slot)'],[2,3,'listBookings()'],[3,2,'занятые интервалы',true],
 [2,1,'стоимость и номер капсулы',true],[1,3,'saveBooking(booking)'],[1,4,'booking.created'],[1,0,'Booking: цена, капсула, unpaid',true]
]);
sequence('04-sequence-pay','Sequence — учебная оплата',['PaymentDialog / API','PaymentService','BookingService','Repository','DemoGateway'],[
 [0,1,'pay(actor, id, request)'],[1,2,'get(actor, id)'],[1,3,'getPaymentByKey(key)'],[3,1,'предыдущий платёж или null',true],
 [1,4,'charge(serverAmount, method, scenario)'],[4,1,'paid / declined / ошибка',true],[1,3,'saveSettlement(booking, payment)'],[1,0,'результат и квитанция',true]
]);
sequence('05-sequence-cancel','Sequence — отмена и учебный возврат',['Profile / API','PaymentService','Repository','DemoGateway','EventLogger'],[
 [0,1,'cancel(actor, bookingId)'],[1,2,'getBooking / listPayments'],[2,1,'бронь и оплаченный платёж',true],[1,3,'refund(payment), если paid'],
 [3,1,'ok либо ошибка',true],[1,2,'saveSettlement(cancelled, refunded)'],[1,4,'booking.cancelled / payment.refunded'],[1,0,'отменённая бронь, refunded=true',true]
]);
sequence('06-sequence-summary','Sequence — сводка и журнал администратора',['Admin UI / API','ReportService','IRepository','IEventLogger'],[
 [0,1,'summary(actor, filters)'],[1,1,'requireAdmin + проверка дат'],[1,2,'listBookings(), listPayments()'],[2,1,'доступные записи',true],
 [1,1,'агрегация статусов и сумм'],[1,0,'сводка: paid / refunded / pending',true],[0,1,'events(actor)'],[1,3,'list()'],[3,1,'события',true],[1,0,'последние события',true]
]);

content=box(70,95,400,125,'Presentation → HTTP',['UI знает только HTTP DTO','app.js вызывает бизнес-сервисы'],'layer')+
  box(70,300,400,150,'Business',['Модели, сервисы и правила','Зависимость только от контрактов','Нет SQL, Express и DOM'],'layer')+
  box(660,300,420,150,'Infrastructure',['Реализует контракты','SQL / память / шлюз / журнал','Сборка и передача зависимостей: app.js'],'layer')+
  arrow(270,220,270,300,'вызов')+arrow(660,375,470,375,'реализует',true);
write('07-dependencies',frame('Схема зависимостей между слоями',1130,520,content),`flowchart TB
 UI[Presentation] --> HTTP[HTTP / app.js]
 HTTP --> BUSINESS[Business models / services]
 BUSINESS --> PORTS[Structural contracts]
 INFRA[Infrastructure] -. implements .-> PORTS
 ROOT[Composition root: app.js] -. injects .-> BUSINESS`);
content=box(35,110,285,160,'Пользовательский ввод',['BookingInput / PaymentInput','cookie сессии → HTTP-граница','Сумма не принимается от клиента'],'DTO')+
  box(410,110,300,160,'Обработка',['Пользователь → actor','Проверки → модели → сервисы','Booking / Payment → Repository'],'business')+
  box(800,110,290,160,'Результат',['Booking / payment / receipt','или error / code / fields / requestId','UI показывает результат'],'DTO')+
  box(410,390,300,115,'EventLogger',['Время, тип, уровень, ID','Без паролей и токенов'],'audit')+
  arrow(320,190,410,190,'запрос')+arrow(710,190,800,190,'ответ')+arrow(560,270,560,390,'событие');
write('08-data-flow',frame('Потоки данных между компонентами',1130,560,content),`flowchart LR
 INPUT[BookingInput / PaymentInput] --> HTTP[Auth + HTTP DTO]
 HTTP --> SERVICE[Business service]
 SERVICE <--> STORE[IRepository]
 SERVICE --> RESULT[Booking / Payment / Error DTO]
 RESULT --> UI[Presentation]
 SERVICE --> LOG[Sanitized event]`);

const files=fs.readdirSync(folder).filter(f=>f.endsWith('.svg')).sort();
const html=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>RelaxCaps — архитектура</title><style>body{font:16px Arial;background:#edf3f9;color:#233d58;max-width:1450px;margin:30px auto;padding:0 18px}h1{margin-bottom:8px}section{background:white;padding:18px;margin:25px 0;border-radius:14px;overflow:auto}img{width:100%;min-width:800px;display:block}nav a{display:inline-block;margin:7px;color:#135ca1}small{color:#627b93}</style><h1>RelaxCaps · архитектура и взаимодействие</h1><p>Пять бизнес-сервисов, четыре модели, заменяемые адаптеры SQL и памяти.</p><small>Диаграммы соответствуют исходному коду. SVG и Mermaid сохранены рядом.</small><nav>${files.map((f,i)=>`<a href="#d${i}">${esc(f.replace('.svg',''))}</a>`).join('')}</nav>${files.map((f,i)=>`<section id="d${i}"><img src="${f}" alt="${esc(f.replace('.svg',''))}"></section>`).join('')}</html>`;
fs.writeFileSync(path.join(folder,'index.html'),html);
console.log(`Generated ${files.length} SVG diagrams with Mermaid sources and offline index.html`);
