let user = null;
let mode = 'login';
let myBookingData = [];
let profileFilters = {};
const el = id => document.getElementById(id);
function setMode(value) {
  mode = value; const registering = value === 'register'; const resetting = ['reset','email-code','backup','admin-code'].includes(value);
  el('authForm').hidden = resetting; el('resetForm').hidden = !['backup','admin-code'].includes(value);
  el('recoveryMethods').hidden=!resetting;document.querySelectorAll('[data-recovery-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.recoveryMode===(value==='email-code'?'reset':value))));
  el('resetCodeLabel').textContent=value==='admin-code'?'Временный код администратора':'Резервный код';el('resetCodeHint').textContent=value==='admin-code'?'Введите код, полученный от администратора после подтверждения личности. Он действует 30 минут и используется один раз.':'Используйте сохранённый резервный код. Если его нет, напишите администратору.';
  el('emailRequestForm').hidden = value !== 'reset'; el('emailResetForm').hidden = value !== 'email-code';
  el('switchHint').hidden = resetting; el('forgotHint').hidden = value !== 'login';
  el('resetForm').reset(); el('resetMessage').textContent = '';
  el('resetForm').querySelectorAll('[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
  el('registrationFields').hidden = !registering;
  for (const id of ['firstName','lastName','phone','email']) { el(id).required = registering; el(id).disabled = !registering; }
  el('authTitle').textContent = resetting ? 'Восстановление пароля' : registering ? 'Создание аккаунта' : 'Вход в аккаунт';
  el('authHint').textContent = value === 'reset' ? 'Забыли пароль? Укажите почту, привязанную к аккаунту.' : value === 'email-code' ? 'Проверьте почту и задайте новый пароль.' : value === 'admin-code' ? 'Восстановление по коду администратора.' : value === 'backup' ? 'Используйте сохранённый резервный код.' : registering ? 'Создайте аккаунт для комфортных путешествий.' : 'Рады видеть вас снова. Продолжим путешествие?';
  for (const id of ['emailRequestMessage','emailResetMessage']) el(id).textContent = '';
  el('emailResetPassword').value = ''; el('emailResetConfirm').value = '';
  el('authSubmit').textContent = registering ? 'Создать аккаунт' : 'Войти';
  el('passwordHint').hidden = !registering;
  el('authLogin').maxLength = registering ? 30 : 100;
  el('authLogin').pattern = registering ? '[A-Za-z0-9_]{3,30}' : '.+';
  el('authLogin').title = registering ? '3–30 латинских букв, цифр или _' : '';
  el('authPass').minLength = registering ? 8 : 1;
  el('authPass').autocomplete = registering ? 'new-password' : 'current-password';
  el('authPass').value = ''; el('authMessage').textContent = '';
  el('loginTab').classList.toggle('active',value === 'login'); el('registerTab').classList.toggle('active',registering);
  el('loginTab').setAttribute('aria-pressed',String(value === 'login')); el('registerTab').setAttribute('aria-pressed',String(registering));
  el('switchHint').innerHTML = registering ? '<a href="#" data-mode="login">Уже есть аккаунт? Войти</a>' : '<a href="#" data-mode="register">Нет аккаунта? Зарегистрироваться</a>';
}
el('switchHint').addEventListener('click',event => { const link = event.target.closest('[data-mode]'); if (link) { event.preventDefault(); setMode(link.dataset.mode); } });
el('phone').addEventListener('input',() => { el('phone').value = el('phone').value.replace(/[^0-9]/g,''); });
el('authForm').addEventListener('submit',async event => {
  event.preventDefault(); const button = el('authSubmit'); if (button.disabled) return;
  button.disabled = true; el('authMessage').textContent = '';
  try {
    const body = {login:el('authLogin').value.trim(),password:el('authPass').value};
    if (mode === 'register') Object.assign(body,{firstName:el('firstName').value.trim(),lastName:el('lastName').value.trim(),phone:el('phone').value,email:el('email').value.trim()});
    const data = await api('/api/auth/'+(mode === 'register' ? 'register' : 'login'),{method:'POST',body:JSON.stringify(body)});
    user = data.user; localStorage.setItem('user',JSON.stringify(user)); el('authPass').value = '';
    if (user.isAdmin) { location.href = '/admin.html'; return; }
    if(new URLSearchParams(location.search).get('next')==='booking'){
      let selection={};try{selection=JSON.parse(sessionStorage.getItem('relaxcaps-stay')||'{}');}catch{}
      sessionStorage.removeItem('relaxcaps-stay');
      const query=new URLSearchParams();for(const key of ['date','time','duration'])if(selection[key])query.set(key,selection[key]);
      location.href='/booking.html?'+query;return;
    }
    await renderProfile(); notify(mode === 'register' ? 'Аккаунт создан.' : 'Вы вошли в аккаунт.','success');
    if (data.recoveryCode) el('profileRecoveryCode').show({code:data.recoveryCode,login:user.login});
  } catch(error) { el('authMessage').textContent = error.message; notify(error.message,'error'); }
  finally { button.disabled = false; }
});
async function restoreSession() {
  try { const data = await api('/api/auth/me'); user = data.user;
    if (user) { localStorage.setItem('user',JSON.stringify(user)); await renderProfile(); }
    else localStorage.removeItem('user');
  } catch(error) { el('authMessage').textContent = error.message; }
  try { const notice = JSON.parse(sessionStorage.getItem('relaxNotice') || 'null'); sessionStorage.removeItem('relaxNotice'); if (notice) notify(notice.message,notice.type); } catch {}
}
async function renderProfile() {
  if (!user) return;
  el('adminLink').hidden = !user.isAdmin; el('authBlock').hidden = true; el('profileBlock').hidden = false;
  el('userInfo').innerHTML = `<p><b>Имя:</b> <span data-user-content>${escapeHtml(user.firstName)} ${escapeHtml(user.lastName)}</span></p><p><b>Телефон:</b> <span data-user-content>${escapeHtml(user.phone)}</span></p><p><b>Логин:</b> <span data-user-content>${escapeHtml(user.login)}</span></p><p><b>Почта:</b> ${user.email?'<span data-user-content>'+escapeHtml(user.email)+'</span>':'<span>Ещё не привязана</span>'}</p>`;
  el('profileEmail').value = user.email || '';
  el('emailSettings').open = !user.email;
  await loadMyBookings();
}
async function loadMyBookings() {
  try {
    const all = await api('/api/bookings'); myBookingData = all.filter(item => item.userId === user.id);
    renderMyBookings();
  } catch(error) { el('myBookings').textContent = 'Не удалось загрузить бронирования. Нажмите «Обновить список».'; notify(error.message,'error'); }
}
function renderMyBookings() {
  const rows = RelaxData.filterBookings(myBookingData,profileFilters);
  el('myBookingCount').textContent = `Найдено: ${rows.length} из ${myBookingData.length}`;
  el('myBookings').innerHTML = rows.length ? rows.map(b => `<article class="booking-item"><p class="record-id">ID: ${escapeHtml(b.id)}</p><p><b>${escapeHtml(b.name)}</b></p><p class="booking-date">${escapeHtml(RelaxI18n.dateTime(`${b.date}T${b.time.slice(0,5)}:00+05:00`,{year:true}))} · ${escapeHtml(b.duration)} ${RelaxI18n.lang==='kk'?'сағ.':'ч.'}</p><p>Телефон: ${escapeHtml(b.phone)}</p><p class="muted">${escapeHtml(b.capsuleId || "Капсула")}</p><status-badge value="${escapeHtml(b.status)}"></status-badge>${RelaxBookingUI.paymentInfo(b)}<div class="record-actions">${RelaxBookingUI.actions(b)}</div></article>`).join('') : `<div class="empty-state"><p>${myBookingData.length ? 'По вашему запросу ничего не найдено. Измените фильтры или нажмите «Сбросить».' : 'У вас пока нет бронирований.'}</p>${!myBookingData.length?'<a class="btn btn-lime" href="/booking.html" data-kk="Демалыс уақытын таңдау">Выбрать время отдыха</a>':''}</div>`;
}
el('profileFilters').addEventListener('filters-change',event => { profileFilters = event.detail; renderMyBookings(); });
el('myBookings').addEventListener('click',async event => {
  const button = event.target.closest('button[data-edit],button[data-delete],button[data-pay],button[data-receipt],button[data-cancel-booking]'); if (!button || button.disabled) return;
  const id = button.dataset.edit || button.dataset.delete || button.dataset.pay || button.dataset.receipt || button.dataset.cancelBooking; const booking = myBookingData.find(item => item.id === id); if (!booking) return;
  if (button.dataset.pay) { el('profilePayment').open({booking,onChange:loadMyBookings}); return; }
  if (button.dataset.receipt) { await el('profilePayment').showReceipt({booking}); return; }
  if (button.dataset.cancelBooking) { button.disabled = true; try { await RelaxBookingUI.cancel(booking,loadMyBookings); } catch(error) { notify(error.message,'error'); } finally { button.disabled = false; } return; }
  if (button.dataset.edit) {
    el('profileBookingEditor').open({booking,onSave:async values => {
      await api('/api/bookings/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify(values)});
      await loadMyBookings(); notify('Изменения бронирования сохранены.','success');
    }});
  } else if (await askConfirmation(`Удалить бронирование на ${booking.date} в ${booking.time.slice(0,5)}? Остальные записи сохранятся.`,{title:'Удаление бронирования',confirmLabel:'Удалить',danger:true})) {
    button.disabled = true;
    try { await api('/api/bookings/'+encodeURIComponent(id),{method:'DELETE'}); await loadMyBookings(); notify('Бронирование удалено.','success'); }
    catch(error) { notify(error.message,'error'); button.disabled = false; }
  }
});
async function logout() {
  try { await api('/api/auth/logout',{method:'POST'}); user = null; localStorage.removeItem('user'); el('profileBlock').hidden = true; el('authBlock').hidden = false; setMode('login'); notify('Вы вышли из аккаунта.','info'); }
  catch(error) { notify(error.message,'error'); }
}
const initialMode = new URLSearchParams(location.search).get('mode');
setMode(['register','reset','backup','admin-code'].includes(initialMode) ? initialMode : 'login');
restoreSession();
window.addEventListener('relax-language-change',()=>{ if(user) renderMyBookings(); });
