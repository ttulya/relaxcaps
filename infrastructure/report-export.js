'use strict';
const text = {
 ru:{title:'Отчёт по бронированиям',subtitle:'Учебные операции — реальные деньги не списываются',generated:'Сформирован',period:'Период',all:'За всё время',total:'Бронирования',hours:'Часы отдыха',revenue:'Учебная выручка',refunds:'Возвраты',print:'Печать / сохранить PDF',empty:'За выбранный период бронирований нет.',headers:['ID брони','Гость','Телефон','Дата','Начало','Конец сеанса','Часы','Капсула','Стоимость, KZT','Оплата','Статус'],statuses:{new:'Новая',processed:'Подтверждена',done:'Сеанс завершён',cancelled:'Отменена'},payments:{unpaid:'Ожидает оплаты',paid:'Оплачено',refunded:'Возвращено'}},
 kk:{title:'Брондау есебі',subtitle:'Оқу операциялары — нақты ақша алынбайды',generated:'Жасалған уақыты',period:'Кезең',all:'Барлық уақыт',total:'Брондаулар',hours:'Демалыс сағаттары',revenue:'Оқу түсімі',refunds:'Қайтарымдар',print:'Басып шығару / PDF сақтау',empty:'Таңдалған кезеңде брондаулар жоқ.',headers:['Бронь ID','Қонақ','Телефон','Күні','Басталуы','Аяқталуы','Сағат','Капсула','Құны, KZT','Төлем','Күйі'],statuses:{new:'Жаңа',processed:'Расталған',done:'Сеанс аяқталды',cancelled:'Бас тартылған'},payments:{unpaid:'Төлем күтілуде',paid:'Төленген',refunded:'Қайтарылған'}}
};
const escape = value => String(value ?? '').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
function sessionEnd(booking) {
 const end = new Date(new Date(`${booking.date}T${booking.time.slice(0,5)}:00+05:00`).getTime()+Number(booking.duration)*3600000+5*3600000);
 return Number.isNaN(end.getTime()) ? '' : end.toISOString().slice(0,16).replace('T',' ');
}
function renderReport(report,{format='csv',lang='ru',now=new Date()}={}) {
 const l = text[lang] || text.ru;
 const rows = report.bookings.map(b=>[b.id,b.name,b.phone,b.date,b.time.slice(0,5),sessionEnd(b),b.duration,b.capsuleId||'',b.amount??0,l.payments[b.paymentStatus]||l.payments.unpaid,l.statuses[b.status]||b.status]);
 const period = report.filters.from || report.filters.to ? `${report.filters.from||'…'} — ${report.filters.to||'…'}` : l.all;
 const generated = now.toLocaleString(lang==='kk'?'kk-KZ':'ru-KZ',{timeZone:'Asia/Qyzylorda'});
 if (format==='csv') {
   const cell = value => { let result=String(value??''); if(typeof value!=='number' && /^[\s]*[=+@\-\t\r]/.test(result)) result="'"+result; return '"'+result.replace(/"/g,'""')+'"'; };
   return '\ufeff'+[l.headers,...rows,[],[l.total,report.summary.total],[l.hours,report.summary.hours],[l.revenue,report.summary.revenue],[l.refunds,report.summary.refunded],[l.period,period],[l.generated,generated],[l.subtitle]].map(row=>row.map(cell).join(';')).join('\r\n');
 }
 const cards = [[l.total,report.summary.total],[l.hours,report.summary.hours],[l.revenue,report.summary.revenue+' ₸'],[l.refunds,report.summary.refunded+' ₸']];
 return `<!doctype html><html lang="${lang==='kk'?'kk':'ru'}"><meta charset="utf-8"><title>RelaxCaps — ${l.title}</title><style>*{box-sizing:border-box}body{font:14px 'Segoe UI',Arial;color:#142336;margin:40px}header{border-bottom:3px solid #203f69;padding-bottom:24px}h1{font-size:30px}small,p{color:#526277}.cards{display:flex;gap:16px;margin:28px 0}.cards div{flex:1;border:1px solid #d8e1ea;padding:18px;border-radius:8px}.cards b{display:block;font-size:24px;margin-top:9px}table{width:100%;border-collapse:collapse;font-size:11px}th,td{text-align:left;padding:11px 8px;border-bottom:1px solid #dce3eb;overflow-wrap:anywhere}th{background:#edf2f7}td:first-child{max-width:100px}button{float:right;background:#203f69;color:white;border:0;border-radius:8px;padding:12px;cursor:pointer}footer{margin-top:24px;font-size:12px;color:#6c7b8d}@media print{body{margin:10mm}button{display:none}.cards div{break-inside:avoid}thead{display:table-header-group}tr{break-inside:avoid}@page{size:A4 landscape;margin:10mm}</style><header><button onclick="window.print()">${l.print}</button><b>RELAXCAPS / OPERATIONS</b><h1>${l.title}</h1><p>${l.period}: ${escape(period)} · ${l.generated}: ${escape(generated)} (UTC+5)</p></header><div class="cards">${cards.map(([label,value])=>`<div>${label}<b>${escape(value)}</b></div>`).join('')}</div><table><thead><tr>${l.headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map(row=>`<tr>${row.map(value=>`<td>${escape(value)}</td>`).join('')}</tr>`).join(''):`<tr><td colspan="11">${l.empty}</td></tr>`}</tbody></table><footer>${l.subtitle} · RelaxCaps</footer></html>`;
}
module.exports = {renderReport,sessionEnd};
