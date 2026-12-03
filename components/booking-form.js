class BookingForm extends HTMLElement {
  connectedCallback() {
    const prefix = this.id || 'bookingEditor';
    const fields = [
      ['name','Имя и фамилия','text','autocomplete="name" minlength="2" maxlength="200"'],
      ['phone','Телефон','tel','autocomplete="tel" inputmode="numeric" maxlength="15" placeholder="77001234567"'],
      ['date','Дата','date',''],['time','Время','time','step="60"'],
      ['duration','Длительность, ч.','number','min="1" max="24" step="1"']
    ];
    this.innerHTML = `<dialog class="app-dialog booking-dialog" aria-labelledby="${prefix}Title"><div class="dialog-step" data-kk="3 ҚАДАМНЫҢ 2-ШІСІ · МӘЛІМЕТТЕРІҢІЗ">ШАГ 2 ИЗ 3 · ВАШИ ДАННЫЕ</div><h2 id="${prefix}Title">Бронирование</h2><p class="muted">Время Кызылорды (UTC+5). Все поля обязательны.</p><form novalidate>${fields.map(([name,label,type,attrs]) => `<div class="form-field"><label for="${prefix}-${name}">${label}</label><input name="${name}" id="${prefix}-${name}" type="${type}" ${attrs} required aria-describedby="${prefix}-${name}Error"><span class="field-error" id="${prefix}-${name}Error" data-error="${name}"></span></div>`).join('')}<div class="booking-quote" role="status" aria-live="polite"></div><p class="field-error form-error" role="alert"></p><div class="form-actions"><button type="button" class="btn btn-secondary" data-cancel>Отмена</button><button type="submit" class="btn">Сохранить</button></div></form></dialog>`;
    this.dialog = this.querySelector('dialog'); this.form = this.querySelector('form');
    this.querySelector('[data-cancel]').addEventListener('click',() => this.requestClose());
    this.dialog.addEventListener('cancel',event => { event.preventDefault(); this.requestClose(); });
    this.dialog.addEventListener('click',event => {
      const rect = this.dialog.getBoundingClientRect();
      if (event.target === this.dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) this.requestClose();
    });
    this.form.addEventListener('input',event => {
      const name = event.target.name;
      this.querySelector(`[data-error="${name}"]`)?.replaceChildren();
      event.target.removeAttribute('aria-invalid'); this.querySelector('.form-error').textContent = '';
      if (['date','time','duration'].includes(name)) this.scheduleQuote();
    });
    this.form.addEventListener('submit',event => { event.preventDefault(); this.save(); });
  }
  read() { const values = Object.fromEntries(new FormData(this.form)); return {...values,name:values.name.trim(),phone:values.phone.trim(),duration:Number(values.duration)}; }
  open({booking = null,user = null,duration = '',selection = {},onSave}) {
    if (this.dialog.open) return;
    this.booking = booking ? {...booking} : null; this.onSave = onSave;this.querySelector('.dialog-step').hidden=Boolean(booking);
    this.form.reset(); this.querySelectorAll('.field-error').forEach(el => { el.textContent = ''; });
    this.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
    this.querySelector('h2').textContent = booking ? 'Редактирование бронирования' : 'Новое бронирование';
    const values = booking || {name:[user?.firstName,user?.lastName].filter(Boolean).join(' '),phone:user?.phone || '',date:selection.date || '',time:selection.time || '',duration};
    for (const name of ['name','phone','date','time','duration']) this.form.elements[name].value = values[name] ?? '';
    if (booking?.time) this.form.elements.time.value = booking.time.slice(0,5);
    this.form.elements.duration.readOnly = booking?.paymentStatus === 'paid';
    this.querySelector('[type="submit"]').textContent = booking ? 'Сохранить' : 'Продолжить к оплате';
    const today = RelaxValidation.venueNow().date;
    this.form.elements.date.min = booking?.date && booking.date < today ? booking.date : today;
    this.original = JSON.stringify(this.read());
    this.dialog.showModal(); this.form.elements.name.focus();
    this.scheduleQuote();
  }
  scheduleQuote() { clearTimeout(this.quoteTimer); this.quoteVersion = (this.quoteVersion || 0) + 1; const version = this.quoteVersion; this.quoteTimer = setTimeout(() => this.updateQuote(version),200); }
  async updateQuote(version) {
    const values = this.read(); const target = this.querySelector('.booking-quote');
    if (!values.duration) { target.textContent = 'Выберите длительность для расчёта стоимости.'; return; }
    try {
      const quote = await api('/api/quote?duration='+encodeURIComponent(values.duration));
      if (version !== this.quoteVersion) return;
      const amount = this.booking?.paymentStatus === 'paid' ? this.booking.amount : quote.amount;
      target.innerHTML = `<span>Стоимость ${this.booking?.paymentStatus === 'paid' ? '(оплачено)' : ''}</span><strong>${RelaxI18n.number(amount)} ₸</strong><small>Учебная оплата. Фиксированный тарифный курс: ${quote.rate} ₸/USD.</small>`;
      if(values.date && values.time) {
        const end=new Date(new Date(values.date+'T'+values.time.slice(0,5)+':00+05:00').getTime()+values.duration*3600000);
        if(!Number.isNaN(end.getTime())) target.insertAdjacentHTML('beforeend',`<div class="quote-end"><span>${RelaxI18n.lang==='kk'?'Сеанс аяқталады':'Окончание сеанса'}</span><b>${RelaxI18n.dateTime(end)}</b></div>`);
      }
      if (values.date && values.time && !this.booking) {
        const result = await api('/api/availability?'+new URLSearchParams({date:values.date,time:values.time,duration:values.duration}));
        if (version === this.quoteVersion) target.insertAdjacentHTML('beforeend',`<small class="${result.available ? 'availability-ok' : 'field-error'}">Свободно капсул: ${result.available} из ${result.capacity}</small>`);
      }
    } catch(error) { if (version === this.quoteVersion) target.textContent = error.message; }
  }
  async requestClose() {
    if (this.pending) return;
    if (JSON.stringify(this.read()) !== this.original && !await askConfirmation('Введённые изменения не сохранятся. Закрыть форму?',{title:'Отменить изменения?',confirmLabel:'Закрыть форму'})) return;
    this.dialog.close();
  }
  async save() {
    if (this.pending) return;
    const values = this.read();
    const unchangedDate = this.booking && values.date === this.booking.date && values.time === this.booking.time.slice(0,5);
    const errors = RelaxValidation.validateBooking(values,{allowPast:Boolean(unchangedDate)});
    this.querySelectorAll('[data-error]').forEach(el => { el.textContent = errors[el.dataset.error] || ''; });
    for (const name of ['name','phone','date','time','duration']) this.form.elements[name].setAttribute('aria-invalid',String(Boolean(errors[name])));
    if (Object.keys(errors).length) { this.querySelector('.form-error').textContent = 'Исправьте выделенные поля формы.'; this.form.elements[Object.keys(errors)[0]].focus(); return; }
    this.pending = true;
    this.querySelectorAll('button,input').forEach(control => { control.disabled = true; });
    try { const result = await this.onSave(values); this.dialog.close(); result?.afterClose?.(); }
    catch (error) {
      this.querySelector('.form-error').textContent = error.message;
      for (const [name,message] of Object.entries(error.fields || {})) { const target = this.querySelector(`[data-error="${name}"]`); if (target) target.textContent = message; }
    }
    finally { this.pending = false; this.querySelectorAll('button,input').forEach(control => { control.disabled = false; }); }
  }
}
customElements.define('booking-form', BookingForm);


