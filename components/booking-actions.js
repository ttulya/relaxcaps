window.RelaxBookingUI = {
  money(amount) { return amount == null ? 'Рассчитается при оплате' : RelaxI18n.money(amount); },
  paymentInfo(booking) {
    const labels = {unpaid:'Ожидает оплаты',paid:'Оплачено',refunded:'Возвращено'};
    return `<div class="booking-payment"><strong>${this.money(booking.amount)}</strong><span class="payment-state payment-${escapeHtml(booking.paymentStatus || 'unpaid')}">${labels[booking.paymentStatus] || labels.unpaid}</span></div>`;
  },
  actions(booking,{admin = false} = {}) {
    const closed = ['cancelled','done'].includes(booking.status);
    const started = new Date(`${booking.date}T${booking.time.slice(0,5)}:00+05:00`).getTime() <= Date.now();
    let actions = '';
    if(admin && booking.status!=='cancelled')actions+=`<button class="btn btn-secondary" data-travel-document="${escapeHtml(booking.id)}">Справка</button>`;
    if (!closed && !started) {
      if (!admin && booking.paymentStatus !== 'paid') actions += `<button class="btn" data-pay="${escapeHtml(booking.id)}">Оплатить</button>`;
      actions += `<button class="btn btn-secondary" data-edit="${escapeHtml(booking.id)}">Редактировать</button><button class="btn btn-danger" data-cancel-booking="${escapeHtml(booking.id)}">${booking.paymentStatus === 'paid' ? 'Отменить с возвратом' : 'Отменить'}</button>`;
    }
    if (['paid','refunded'].includes(booking.paymentStatus)) actions += `<button class="btn btn-secondary" data-receipt="${escapeHtml(booking.id)}">Квитанция</button>`;
    if (!started && !['paid','refunded'].includes(booking.paymentStatus)) actions += `<button class="btn btn-secondary" data-delete="${escapeHtml(booking.id)}">Удалить</button>`;
    return actions;
  },
  async cancel(booking,reload) {
    const paid = booking.paymentStatus === 'paid';
    if (!await askConfirmation(paid ? `Отменить бронь на ${booking.date} в ${booking.time.slice(0,5)}? Учебная оплата ${this.money(booking.amount)} будет полностью возвращена.` : `Отменить бронь на ${booking.date} в ${booking.time.slice(0,5)}? Капсула освободится.`,
      {title:'Отмена бронирования',confirmLabel:paid ? 'Отменить и вернуть' : 'Отменить бронь',danger:true})) return;
    await api(`/api/bookings/${encodeURIComponent(booking.id)}/cancel`,{method:'POST'});
    await reload(); notify(paid ? 'Бронирование отменено. Учебный возврат выполнен.' : 'Бронирование отменено.','success');
  }
};

