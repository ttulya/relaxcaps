'use strict';
const path=require('path');
const PDFKit=require('pdfkit');
const PDFDocument=PDFKit.PDFDocument||PDFKit;
const ink='#173348',muted='#718694',line='#d9e3e9';
const money=value=>new Intl.NumberFormat('ru-KZ',{maximumFractionDigits:0}).format(value)+' ₸';
function dateTime(value){
 const date=new Date(value);if(Number.isNaN(date.getTime()))return '—';
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Qyzylorda',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
 return `${parts.day}.${parts.month}.${parts.year} ${parts.hour}:${parts.minute}`;
}
const start=b=>new Date(`${b.date}T${b.time.slice(0,5)}:00+05:00`);
const end=b=>new Date(start(b).getTime()+Number(b.duration)*3600000);
const labels={
 ru:{receipt:'Квитанция об оплате',refund:'Квитанция о возврате',demo:'УЧЕБНЫЙ ДОКУМЕНТ',number:'Номер квитанции',guest:'Гость',booking:'Бронирование',capsule:'Капсула',arrival:'Начало сеанса',departure:'Окончание сеанса',duration:'Длительность',hours:'ч.',amount:'Сумма',paid:'Оплачено',refunded:'Возвращено',payment:'Оплата',method:'Способ оплаты',card:'Карта (имитация)',kaspi:'Kaspi (имитация)',paymentDate:'Дата оплаты',refundDate:'Дата возврата',reference:'Операция',issued:'Сформировано',page:'Страница',receiptNote:'Учебная квитанция. Реальные деньги не списывались. Не является фискальным чеком и не подтверждает фактические расходы.',stay:'Справка об оказанных услугах размещения',reservation:'Подтверждение бронирования',confirmation:'Подтверждение бронирования и оплаты',employer:'Для предоставления работодателю',company:'Организация работодателя',trip:'Основание командировки',issuer:'Сформировал администратор',details:'ДАННЫЕ СЕАНСА',paymentDetails:'ДАННЫЕ ОПЛАТЫ',unpaid:'Не оплачено',serviceNote:'По данным системы сеанс завершён. Гостю предоставлена индивидуальная капсула отдыха на указанный период.',bookingNote:'Справка подтверждает сведения о бронировании в системе. Она не подтверждает фактическое проживание или оказание услуги до завершения сеанса.',certificateNote:'Учебный документ, сформированный из данных бронирования и имитационной оплаты. Не заменяет фискальный чек, акт оказанных услуг или иные первичные документы. Набор документов для возмещения уточняется в бухгалтерии работодателя.',recipient:'По месту требования',referenceNumber:'Номер документа'},
 kk:{receipt:'Төлем түбіртегі',refund:'Қайтарым түбіртегі',demo:'ОҚУ ҚҰЖАТЫ',number:'Түбіртек нөмірі',guest:'Қонақ',booking:'Брондау',capsule:'Капсула',arrival:'Сеанстың басталуы',departure:'Сеанстың аяқталуы',duration:'Ұзақтығы',hours:'сағ.',amount:'Сомасы',paid:'Төленген',refunded:'Қайтарылған',payment:'Төлем',method:'Төлем тәсілі',card:'Карта (үлгі)',kaspi:'Kaspi (үлгі)',paymentDate:'Төлем күні',refundDate:'Қайтарылған күні',reference:'Операция',issued:'Жасалған уақыты',page:'Бет',receiptNote:'Оқу түбіртегі. Нақты ақша алынған жоқ. Фискалдық чек болып табылмайды және нақты шығындарды растамайды.',stay:'Орналастыру қызметі туралы анықтама',reservation:'Брондауды растау',confirmation:'Брондау мен төлемді растау',employer:'Жұмыс берушіге ұсыну үшін',company:'Жұмыс беруші ұйым',trip:'Іссапар негізі',issuer:'Жасаған әкімші',details:'СЕАНС ДЕРЕКТЕРІ',paymentDetails:'ТӨЛЕМ ДЕРЕКТЕРІ',unpaid:'Төленбеген',serviceNote:'Жүйе деректеріне сәйкес сеанс аяқталған. Қонаққа көрсетілген кезеңге жеке демалыс капсуласы ұсынылған.',bookingNote:'Анықтама жүйедегі брондау деректерін растайды. Сеанс аяқталғанға дейін нақты тұруды немесе қызметтің көрсетілгенін растамайды.',certificateNote:'Брондау мен үлгілік төлем деректерінен жасалған оқу құжаты. Фискалдық чекті, көрсетілген қызмет актісін немесе басқа бастапқы құжаттарды алмастырмайды. Өтемақы үшін қажетті құжаттарды жұмыс берушінің бухгалтериясынан нақтылаңыз.',recipient:'Талап етілген жерге',referenceNumber:'Құжат нөмірі'}
};
function makePdf({title,lang,now,compact=false},draw){
 return new Promise((resolve,reject)=>{
  const doc=new PDFDocument({size:'A4',margins:{top:44,left:48,right:48,bottom:64},bufferPages:true,info:{Title:'RelaxCaps — '+title,Author:'RelaxCaps',CreationDate:new Date(now)}});
  const chunks=[];doc.on('data',chunk=>chunks.push(chunk));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);
  doc.registerFont('Regular',path.join(__dirname,'../styles/fonts/NotoSans-Regular.ttf'));
  doc.registerFont('Bold',path.join(__dirname,'../styles/fonts/NotoSans-Bold.ttf'));
  const l=labels[lang]||labels.ru;
  const width=doc.page.width-96;
  function ensure(height){if(doc.y+height>doc.page.height-(compact?80:100)){doc.addPage();doc.font('Bold').fontSize(11).fillColor(ink).text('RELAXCAPS',48,42);doc.y=76;}}
  function paragraph(text,{size=10,color=muted}={}){doc.font('Regular').fontSize(size);const h=doc.heightOfString(text,{width,lineGap:4});ensure(h+14);doc.fillColor(color).text(text,48,doc.y,{width,lineGap:4});doc.y+=compact?10:14;}
  function row(label,value){doc.font('Regular').fontSize(10);const h=Math.max(compact?14:17,doc.heightOfString(String(value??'—'),{width:width-180,lineGap:3}),doc.heightOfString(label,{width:162,lineGap:3}));ensure(h+15);const y=doc.y;doc.fillColor(muted).text(label,48,y,{width:162,lineGap:3});doc.font('Regular').fillColor(ink).text(String(value??'—'),228,y,{width:width-180,lineGap:3});doc.y=y+h+(compact?7:13);}
  function section(text){ensure(50);doc.y+=compact?4:6;const y=doc.y;doc.font('Bold').fontSize(9).fillColor(muted).text(text,48,y,{width});doc.moveTo(48,y+19).lineTo(48+width,y+19).lineWidth(.7).strokeColor(line).stroke();doc.y=y+(compact?29:35);}
  function total(label,amount){ensure(95);const y=doc.y;doc.roundedRect(48,y,width,compact?66:78,5).fill('#edf3e5');doc.font('Regular').fontSize(10).fillColor('#6c8055').text(label,66,y+10);doc.font('Bold').fontSize(compact?24:27).fillColor(ink).text(money(amount),66,y+29,{width:width-36});doc.y=y+(compact?82:99);}
  try{
   doc.font('Bold').fontSize(18).fillColor(ink).text('relaxcaps',48,44);
   doc.font('Bold').fontSize(8).fillColor(muted).text(l.demo,285,49,{width:width-237,align:'right'});
   doc.moveTo(48,79).lineTo(48+width,79).lineWidth(1).strokeColor(line).stroke();
   doc.font('Bold').fontSize(compact?22:25).fillColor(ink).text(title,48,102,{width,lineGap:3});doc.y+=compact?16:22;
   draw({doc,l,row,paragraph,section,total,ensure});
   const range=doc.bufferedPageRange();
   for(let i=range.start;i<range.start+range.count;i++){
    doc.switchToPage(i);const y=doc.page.height-47;doc.moveTo(48,y-12).lineTo(48+width,y-12).strokeColor(line).lineWidth(.6).stroke();
    const previous=doc.page.margins.bottom;doc.page.margins.bottom=0;
    doc.font('Regular').fontSize(8).fillColor(muted).text(`${l.issued}: ${dateTime(now)} · UTC+5`,48,y,{width:width-100,lineBreak:false});
    doc.text(`${l.page} ${i+1}/${range.count}`,48+width-90,y,{width:90,align:'right',lineBreak:false});doc.page.margins.bottom=previous;
   }
   doc.end();
  }catch(error){doc.destroy();reject(error);}
 });
}
function receiptPdf(receipt,{lang='ru',now=new Date()}={}){
 const {booking,payment}=receipt,l=labels[lang]||labels.ru,refunded=payment.status==='refunded';
 return makePdf({title:refunded?l.refund:l.receipt,lang,now},({row,paragraph,section,total})=>{
  total(refunded?l.refunded:l.paid,payment.amount);
  row(l.number,payment.id);row(l.guest,booking.name);row(l.booking,booking.id);
  section(l.details);row(l.capsule,booking.capsuleId||'—');row(l.arrival,dateTime(start(booking)));row(l.departure,dateTime(end(booking)));row(l.duration,booking.duration+' '+l.hours);
  section(l.paymentDetails);row(l.method,payment.method==='kaspi'?l.kaspi:l.card);row(l.paymentDate,dateTime(payment.createdAt));if(payment.refundedAt)row(l.refundDate,dateTime(payment.refundedAt));row(l.reference,payment.reference);
  paragraph(l.receiptNote,{size:9});
 });
}
function stayCertificatePdf(data,{lang='ru',now=new Date()}={}){
 const {booking,payment,employer,tripReference,issuer,completed}=data,l=labels[lang]||labels.ru;
 return makePdf({title:completed?l.stay:payment?l.confirmation:l.reservation,lang,now,compact:true},({row,paragraph,section,total})=>{
  paragraph(l.employer,{size:11,color:ink});
  row(l.referenceNumber,`RC-${booking.id.slice(0,12).toUpperCase()}`);row(l.guest,booking.name);row(l.company,employer||l.recipient);if(tripReference)row(l.trip,tripReference);
  paragraph(completed?l.serviceNote:l.bookingNote,{color:ink});
  section(l.details);row(l.booking,booking.id);row(l.capsule,booking.capsuleId||'—');row(l.arrival,dateTime(start(booking)));row(l.departure,dateTime(end(booking)));row(l.duration,booking.duration+' '+l.hours);
  total(payment?(payment.status==='refunded'?l.refunded:l.paid):l.amount,payment?.amount??booking.amount);
  if(!payment)row(l.payment,l.unpaid);
  if(payment){row(l.number,payment.id);row(l.method,payment.method==='kaspi'?l.kaspi:l.card);row(l.paymentDate,dateTime(payment.createdAt));if(payment.refundedAt)row(l.refundDate,dateTime(payment.refundedAt));}
  row(l.issuer,issuer);paragraph(l.certificateNote,{size:9});
 });
}
module.exports={receiptPdf,stayCertificatePdf,dateTime};

