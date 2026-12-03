let bookings = [];
let adminFilters = {};
const byId = id => document.getElementById(id);
async function adminLogout() {
  try { await api('/api/auth/logout',{method:'POST'}); localStorage.removeItem('user'); location.href = '/profile.html'; }
  catch(error) { notify(error.message,'error'); }
}
async function load() {
  try { bookings = await api('/api/bookings'); renderBookings(); populateDocumentGuests(); await loadSummary(); }
  catch(error) { notify(error.message,'error'); byId('noData').hidden = false; byId('noData').textContent = 'Не удалось загрузить бронирования. Попробуйте обновить список.'; }
}
function renderBookings() {
  const rows = RelaxData.filterBookings(bookings,adminFilters);
  byId('count').textContent = bookings.length; byId('resultCount').textContent = `Показано: ${rows.length} из ${bookings.length}`;
  byId('tableWrap').hidden = !rows.length; byId('noData').hidden = Boolean(rows.length);
  byId('noData').textContent = bookings.length ? 'По вашему запросу ничего не найдено. Измените фильтры или нажмите «Сбросить».' : 'Нет ни одного бронирования.';
  byId('tbody').innerHTML = rows.map(b => `<tr><td>${escapeHtml(b.id)}</td><td>${escapeHtml(b.name)}</td><td>${escapeHtml(b.phone)}</td><td>${escapeHtml(b.date)}<br>${escapeHtml(b.time.slice(0,5))}</td><td>${escapeHtml(b.duration)}</td><td>${RelaxBookingUI.paymentInfo(b)}<small>${escapeHtml(b.capsuleId || "—")}</small></td><td><status-badge value="${escapeHtml(b.status)}"></status-badge><select class="status-select" aria-label="Статус брони ${escapeHtml(b.id)}" data-status="${escapeHtml(b.id)}">${Object.entries(RelaxValidation.statuses).filter(([value]) => value === b.status || (b.status === "new" && b.paymentStatus === "paid" && value === "processed") || (b.status === "processed" && value === "done")).map(([value,label]) => `<option value="${value}" ${value === b.status ? 'selected' : ''}>${label}</option>`).join('')}</select></td><td><div class="record-actions">${RelaxBookingUI.actions(b,{admin:true})}</div></td></tr>`).join('');
}
let summaryVersion=0;
let summaryTimer;
byId('adminFilters').addEventListener('filters-change',event => { adminFilters = event.detail; renderBookings(); clearTimeout(summaryTimer);summaryTimer=setTimeout(()=>loadSummary().catch(error=>notify(error.message,'error')),300); });
byId('tbody').addEventListener('change',async event => {
  const control = event.target.closest('[data-status]'); if (!control) return;
  control.disabled = true;
  try { await api('/api/bookings/'+encodeURIComponent(control.dataset.status),{method:'PATCH',body:JSON.stringify({status:control.value})}); await load(); notify('Статус бронирования обновлён.','success'); }
  catch(error) { notify(error.message,'error'); renderBookings(); }
});
byId('tbody').addEventListener('click',async event => {
  const button = event.target.closest('button[data-edit],button[data-delete],button[data-receipt],button[data-cancel-booking],button[data-travel-document]'); if (!button || button.disabled) return;
  const id = button.dataset.edit || button.dataset.delete || button.dataset.receipt || button.dataset.cancelBooking || button.dataset.travelDocument; const booking = bookings.find(item => item.id === id); if (!booking) return;
  if(button.dataset.travelDocument){byId('travelDocuments').open=true;byId('documentGuest').value=guestKey(booking);populateDocumentBookings(booking.id);byId('travelDocuments').scrollIntoView({behavior:'smooth',block:'start'});byId('documentEmployer').focus({preventScroll:true});return;}
  if (button.dataset.receipt) { await byId('adminPayment').showReceipt({booking}); return; }
  if (button.dataset.cancelBooking) { button.disabled = true; try { await RelaxBookingUI.cancel(booking,load); } catch(error) { notify(error.message,'error'); } finally { button.disabled = false; } return; }
  if (button.dataset.edit) {
    byId('adminBookingEditor').open({booking,onSave:async values => {
      await api('/api/bookings/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify(values)}); await load(); notify('Бронирование обновлено.','success');
    }});
  } else if (await askConfirmation(`Удалить бронь «${booking.name}» на ${booking.date} в ${booking.time.slice(0,5)}? Удалится только выбранная запись.`,{title:'Удаление бронирования',confirmLabel:'Удалить',danger:true})) {
    button.disabled = true;
    try { await api('/api/bookings/'+encodeURIComponent(id),{method:'DELETE'}); await load(); notify('Выбранная бронь удалена.','success'); }
    catch(error) { notify(error.message,'error'); button.disabled = false; }
  }
});
load();
byId('adminRecoveryForm').addEventListener('submit',async event=>{
  event.preventDefault();const button=event.submitter;if(button?.disabled) return;
  const login=byId('customerRecoveryLogin').value.trim();
  if(!await askConfirmation('Вы подтвердили личность пользователя «'+login+'»? Новый код заменит его предыдущий код восстановления.',{title:'Выдать код восстановления?',confirmLabel:'Выдать код'})) return;
  if(button) button.disabled=true;byId('adminRecoveryMessage').textContent='';
  try {
    const result=await api('/api/admin/recovery-code',{method:'POST',body:JSON.stringify({login,password:byId('adminRecoveryPassword').value,identityVerified:byId('adminIdentityVerified').checked,verificationNote:byId('adminVerificationNote').value.trim()})});
    byId('adminRecoveryCode').show(result);
  } catch(error) {byId('adminRecoveryMessage').textContent=error.message;}
  finally {byId('adminRecoveryPassword').value='';if(button) button.disabled=false;}
});
byId('adminRecoveryForm').addEventListener('input',()=>{byId('adminRecoveryMessage').textContent='';});

async function loadSummary() {
 const version=++summaryVersion;
 const data = await api('/api/admin/summary?'+new URLSearchParams(adminFilters));
 if(version!==summaryVersion)return;
 byId('adminSummary').innerHTML = [['Бронирования',data.total],['Ожидают оплаты',data.pending],['Учебная выручка',RelaxBookingUI.money(data.revenue)],['Возвраты',RelaxBookingUI.money(data.refunded)]].map(([label,value])=>'<article class="summary-card"><span>'+label+'</span><strong>'+escapeHtml(value)+'</strong></article>').join('');
 byId('statusBreakdown').innerHTML=Object.entries(data.statuses).map(([status,count])=>`<div class="status-bar-row"><span>${RelaxI18n.t(RelaxValidation.statuses[status])}</span><div class="status-bar-track"><i class="status-fill-${status}" style="width:${data.total?Math.round(count/data.total*100):0}%"></i></div><b>${count}</b></div>`).join('');
 const paidRatio=data.total?Math.round(data.paid/data.total*100):0;
 const avg=data.paid?Math.round(data.revenue/data.paid):0;
 byId('periodMetrics').innerHTML=[[RelaxI18n.lang==='kk'?'Демалыс сағаттары':'Часов отдыха',data.hours],[RelaxI18n.lang==='kk'?'Төленген брондаулар':'Оплаченных броней',paidRatio+'%'],[RelaxI18n.lang==='kk'?'Орташа оқу төлемі':'Средний учебный платёж',RelaxBookingUI.money(avg)]].map(([label,value])=>`<div><span>${label}</span><b>${value}</b></div>`).join('');
}
document.querySelectorAll('[data-export]').forEach(button=>button.addEventListener('click',async()=>{
 if(button.disabled)return;
 const filters=byId('adminFilters');
 const validation=RelaxValidation.validateDateRange(filters.value.from,filters.value.to);
 if(validation){byId('reportMessage').textContent=validation;return;}
 const buttons=[...document.querySelectorAll('[data-export]')];buttons.forEach(control=>control.disabled=true);byId('reportMessage').textContent='Формируем отчёт…';
 try{
  const query=new URLSearchParams({...adminFilters,format:button.dataset.export,lang:RelaxI18n.lang});
  const response=await fetch('/api/admin/report?'+query,{headers:{Accept:button.dataset.export==='csv'?'text/csv':'text/html'}});
  if(!response.ok){const data=await response.json();throw new Error(data.error||'Не удалось сформировать отчёт.');}
  const blob=await response.blob();const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download=`RelaxCaps-report-${RelaxValidation.venueNow().date}.${button.dataset.export}`;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);byId('reportMessage').textContent='Отчёт скачан.';
 }catch(error){byId('reportMessage').textContent=error.message;notify(error.message,'error');}
 finally{buttons.forEach(control=>control.disabled=false);}
}));
window.addEventListener('relax-language-change',()=>{renderBookings();populateDocumentGuests();loadSummary().catch(()=>{});});
async function loadEvents() {
 try { const events = await api('/api/admin/events'); byId('eventLog').innerHTML = events.length ? events.map(item=>'<p><time>'+escapeHtml(new Date(item.timestamp).toLocaleString('ru-RU',{timeZone:'Asia/Qyzylorda'}))+'</time> <b>'+escapeHtml(item.type)+'</b> '+escapeHtml(item.bookingId || item.code || '')+'</p>').join('') : '<p>Событий пока нет.</p>'; }
 catch(error) { notify(error.message,'error'); }
}
function guestKey(booking){return JSON.stringify([booking.userId,booking.name.trim().toLocaleLowerCase('ru'),booking.phone]);}
function populateDocumentGuests(){
 const select=byId('documentGuest');const selected=select.value;const guests=new Map();
 for(const b of bookings.filter(item=>item.status!=='cancelled'))if(!guests.has(guestKey(b)))guests.set(guestKey(b),b);
 const list=[...guests].sort((a,b)=>a[1].name.localeCompare(b[1].name,'ru'));
 select.innerHTML=`<option value="">${RelaxI18n.t(list.length?'Выберите гостя':'Нет гостей с действующими бронями')}</option>`+list.map(([key,b])=>`<option value="${escapeHtml(key)}">${escapeHtml(b.name)} · ${escapeHtml(b.phone)}</option>`).join('');
 if(guests.has(selected))select.value=selected;
 populateDocumentBookings(byId('documentBooking').value);
}
function populateDocumentBookings(preferred=''){
 const guest=byId('documentGuest').value;const rows=bookings.filter(b=>b.status!=='cancelled'&&guestKey(b)===guest);
 const select=byId('documentBooking');select.innerHTML=`<option value="">${RelaxI18n.t(guest?'Выберите бронирование':'Сначала выберите гостя')}</option>`+rows.map(b=>`<option value="${escapeHtml(b.id)}">${escapeHtml(b.date)} ${escapeHtml(b.time.slice(0,5))} · ${b.duration} ${RelaxI18n.lang==='kk'?'сағ.':'ч.'} · ${escapeHtml(RelaxBookingUI.money(b.amount))}</option>`).join('');
 select.disabled=!guest;if(rows.some(b=>b.id===preferred))select.value=preferred;else if(rows.length===1)select.value=rows[0].id;
 updateDocumentPreview();
}
function updateDocumentPreview(){
 const booking=bookings.find(b=>b.id===byId('documentBooking').value);const target=byId('documentPreview');target.hidden=!booking;byId('documentSubmit').disabled=!booking;byId('documentMessage').textContent='';if(!booking)return;
 const end=new Date(new Date(`${booking.date}T${booking.time.slice(0,5)}:00+05:00`).getTime()+booking.duration*3600000);
 const completed=booking.status==='done'&&end.getTime()<=Date.now();
 target.innerHTML=`<strong>${RelaxI18n.t(completed?'Справка об оказанных услугах размещения':booking.paymentStatus==='paid'?'Подтверждение бронирования и оплаты':'Подтверждение бронирования')}</strong><p><span data-user-content>${escapeHtml(booking.name)}</span> · ${escapeHtml(booking.capsuleId||'—')}</p><p>${RelaxI18n.dateTime(`${booking.date}T${booking.time.slice(0,5)}:00+05:00`,{year:true})} — ${RelaxI18n.dateTime(end,{year:true})}</p><div>${RelaxBookingUI.paymentInfo(booking)}</div>`;
}
byId('documentGuest').addEventListener('change',()=>populateDocumentBookings());
byId('documentBooking').addEventListener('change',updateDocumentPreview);
byId('travelDocumentForm').addEventListener('submit',async event=>{
 event.preventDefault();const button=byId('documentSubmit');if(button.disabled)return;const id=byId('documentBooking').value;if(!bookings.some(b=>b.id===id))return;
 button.disabled=true;byId('documentMessage').textContent='';
 try{await downloadPdf(`/api/admin/bookings/${encodeURIComponent(id)}/travel-document`,{filename:`RelaxCaps-stay-${id}.pdf`,body:{employer:byId('documentEmployer').value.trim(),tripReference:byId('documentTrip').value.trim(),lang:RelaxI18n.lang}});notify('Справка PDF сформирована.','success');}
 catch(error){byId('documentMessage').textContent=error.message;}
 finally{button.disabled=false;}
});

