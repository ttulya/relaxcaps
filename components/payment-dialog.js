class PaymentDialog extends HTMLElement {
  connectedCallback() {
    const prefix = this.id || 'paymentDialog';
    this.innerHTML = `<dialog class="app-dialog payment-dialog" aria-labelledby="${prefix}Title">
      <div class="eyebrow">RELAXCAPS · ОПЛАТА БРОНИ</div><h2 id="${prefix}Title">Оплата бронирования</h2>
      <div class="demo-notice">Учебная оплата — деньги не списываются. Банковские реквизиты вводить не нужно.</div>
      <div class="payment-summary"></div>
      <form novalidate>
        <div class="form-field"><label for="${prefix}Method">Способ оплаты</label><select id="${prefix}Method" name="method"><option value="card">Банковская карта · учебная</option><option value="kaspi">Kaspi · учебная имитация</option></select></div>
        <div class="form-field"><label for="${prefix}Scenario">Учебный сценарий</label><select id="${prefix}Scenario" name="scenario"><option value="success">Успешная оплата</option><option value="decline">Платёж отклонён</option><option value="unavailable">Сервис временно недоступен</option></select></div>
        <label class="checkbox-label"><input type="checkbox" name="acceptedDemo"> Я понимаю, что это учебная оплата без списания денег</label>
        <p class="field-error payment-error" role="alert"></p>
        <div class="form-actions"><button class="btn btn-secondary" type="button" data-close>Оплатить позже</button><button class="btn" type="submit">Оплатить</button></div>
      </form>
      <div class="receipt-view" hidden></div>
      <div class="receipt-actions form-actions" hidden><button type="button" class="btn btn-secondary" data-download>Скачать квитанцию</button><button type="button" class="btn" data-close>Готово</button></div>
    </dialog>`;
    this.dialog = this.querySelector('dialog'); this.form = this.querySelector('form');
    this.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click',() => { if (!this.pending) this.dialog.close(); }));
    this.dialog.addEventListener('cancel',event => { if (this.pending) event.preventDefault(); });
    this.form.addEventListener('submit',event => { event.preventDefault(); this.pay(); });
    this.querySelector('[data-download]').addEventListener('click',() => this.downloadReceipt());
  }
  money(amount) { return RelaxI18n.money(amount); }
  prepare(booking, onChange) {
    if (this.dialog.open) return false;
    this.booking = booking; this.onChange = onChange; this.receipt = null; this.key = crypto.randomUUID();
    this.form.reset(); this.form.hidden = false;
    this.querySelector('.payment-error').textContent = '';
    this.querySelector('.receipt-view').hidden = true; this.querySelector('.receipt-actions').hidden = true;
    this.querySelector('h2').textContent = 'Оплата бронирования';
    const session=RelaxI18n.dateTime(`${booking.date}T${booking.time.slice(0,5)}:00+05:00`,{year:true});
    this.querySelector('.payment-summary').innerHTML = `<p class="muted">${escapeHtml(booking.capsuleId || RelaxI18n.t('Капсула'))} · ${escapeHtml(session)} · ${booking.duration} ${RelaxI18n.lang==='kk'?'сағ.':'ч.'}</p><strong class="payment-total">${this.money(booking.amount)}</strong><p class="record-id">Бронь ${escapeHtml(booking.id)}</p>`;
    this.form.querySelector('[type="submit"]').textContent = `Оплатить ${this.money(booking.amount)}`;
    return true;
  }
  open({booking,onChange}) {
    if (!this.prepare(booking,onChange)) return;
    this.dialog.showModal(); this.form.elements.method.focus();
  }
  async showReceipt({booking,onChange}) {
    if (!this.prepare(booking,onChange)) return;
    try {
      const receipt = await api(`/api/bookings/${encodeURIComponent(booking.id)}/receipt`);
      this.renderReceipt(receipt); this.dialog.showModal();
    } catch(error) { notify(error.message,'error'); }
  }
  async pay() {
    if (this.pending) return;
    const message = this.querySelector('.payment-error');
    if (!this.form.elements.acceptedDemo.checked) { message.textContent = 'Подтвердите, что это учебная оплата.'; this.form.elements.acceptedDemo.focus(); return; }
    this.pending = true; message.textContent = '';
    this.form.querySelectorAll('button,input,select').forEach(control => { control.disabled = true; });
    try {
      const result = await api(`/api/bookings/${encodeURIComponent(this.booking.id)}/pay`,{method:'POST',body:JSON.stringify({
        method:this.form.elements.method.value,scenario:this.form.elements.scenario.value,idempotencyKey:this.key,acceptedDemo:true
      })});
      this.renderReceipt(result); notify('Учебная оплата прошла успешно.','success');
      try { await this.onChange?.(); } catch { notify('Оплата выполнена. Обновите список бронирований.','info'); }
    } catch(error) {
      message.textContent = error.message;
      // A transport error may hide a successful response: retry the same key.
      if (['PAYMENT_DECLINED','GATEWAY_UNAVAILABLE'].includes(error.code)) this.key = crypto.randomUUID();
    } finally {
      this.pending = false; this.form.querySelectorAll('button,input,select').forEach(control => { control.disabled = false; });
    }
  }
  renderReceipt(receipt) {
    this.receipt = receipt; const {payment,booking} = receipt;
    const refunded = payment.status === 'refunded';
    this.form.hidden = true; this.querySelector('.receipt-actions').hidden = false;
    this.querySelector('h2').textContent = refunded ? 'Возврат оформлен' : 'Бронирование оплачено';
    this.querySelector('.receipt-view').hidden = false;
    const timestamp = RelaxI18n.dateTime(payment.createdAt,{year:true});
    this.querySelector('.receipt-view').innerHTML = `<div class="receipt-card"><span class="payment-state ${refunded ? 'payment-refunded' : 'payment-paid'}">${refunded ? 'Возвращено' : 'Оплачено'} · учебная операция</span><dl><dt>Номер квитанции</dt><dd>${escapeHtml(payment.id)}</dd><dt>Сумма</dt><dd>${this.money(payment.amount)}</dd><dt>Способ</dt><dd>${payment.method === 'kaspi' ? 'Kaspi (имитация)' : 'Карта (имитация)'}</dd><dt>Дата оплаты</dt><dd>${escapeHtml(timestamp)}</dd><dt>Операция</dt><dd>${escapeHtml(payment.reference)}</dd></dl><p class="muted">Это учебная квитанция. Она не подтверждает реальное списание денег.</p></div>`;
  }
  async downloadReceipt() {
    if (!this.receipt) return;
    const button=this.querySelector('[data-download]');if(button.disabled)return;button.disabled=true;
    try{await downloadPdf(`/api/bookings/${encodeURIComponent(this.receipt.booking.id)}/receipt.pdf?lang=${RelaxI18n.lang}`,{filename:`RelaxCaps-receipt-${this.receipt.payment.id}.pdf`});}
    catch(error){notify(error.message,'error');}finally{button.disabled=false;}
  }
}
customElements.define('payment-dialog',PaymentDialog);


