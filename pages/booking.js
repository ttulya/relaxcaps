async function openBooking(duration,selection = {}) {
  try {
    const {user} = await api('/api/auth/me');
    if (!user) {
      sessionStorage.setItem('relaxcaps-stay',JSON.stringify({...selection,duration}));
      sessionStorage.setItem('relaxNotice',JSON.stringify({message:'Войдите в аккаунт, чтобы забронировать капсулу.',type:'info'}));
      location.href = '/profile.html?mode=login&next=booking'; return;
    }
    document.getElementById('bookingEditor').open({user,duration,selection,onSave:async values => {
      const booking = await api('/api/bookings',{method:'POST',body:JSON.stringify(values)});
      notify('Бронирование создано. Перейдите к учебной оплате.','success');
      return {afterClose:() => document.getElementById('bookingPayment').open({booking})};
    }});
  } catch(error) { notify(error.message,'error'); }
}
document.querySelectorAll('.tariff-card').forEach(card=>{card.setAttribute('aria-label','Выбрать тариф: '+card.querySelector('.tariff-name').textContent);});
function renderTariffSelection(hours){document.querySelectorAll('.tariff-card').forEach((card,index)=>{const selected=[1,2,3,8][index]===Number(hours);card.classList.toggle('is-selected',selected);card.setAttribute('aria-pressed',String(selected));card.querySelector('.tariff-check').textContent=selected?'✓':'+';});}
document.getElementById('bookingStay').addEventListener('stay-selection-change',event=>renderTariffSelection(event.detail.duration));
renderTariffSelection(document.getElementById('bookingStay').read().duration);

function selectTariff(hours) {
  document.querySelectorAll('.tariff-card').forEach((card,index)=>{ const selected=[1,2,3,8][index]===hours; card.classList.toggle('is-selected',selected); card.setAttribute('aria-pressed',String(selected)); card.querySelector('.tariff-check').textContent=selected?'✓':'+'; });
  document.getElementById('bookingStay').selectDuration(hours);
}
document.querySelectorAll('[data-capsule-tour]').forEach(link => link.addEventListener('click',() => {
  const selection=document.getElementById('bookingStay').read();
  link.href='/capsule.html?'+new URLSearchParams(selection);
}));
