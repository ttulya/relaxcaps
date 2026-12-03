class StayCalculator extends HTMLElement {
 connectedCallback() {
  const compact=this.hasAttribute('compact');
  const prefix=this.id||'stay';
  this.innerHTML=`<div class="stay-calculator ${compact?'calculator-compact':''}"><div class="calculator-heading"><div><span class="eyebrow" data-kk="ДЕМАЛЫСЫҢЫЗДЫ ЖОСПАРЛАҢЫЗ">СПЛАНИРУЙТЕ СВОЮ ПАУЗУ</span><p class="calculator-subtitle" data-kk="Күнін, басталу уақытын және ұзақтығын таңдаңыз. Құнын автоматты есептейміз.">Дата, начало и длительность. Стоимость рассчитается автоматически.</p></div><span class="calculator-zone">UTC+5 · <span data-kk="Қызылорда уақыты">Время Кызылорды</span></span></div><form novalidate><div class="calculator-fields"><label for="${prefix}-date"><span data-kk="Күні">Дата</span><input id="${prefix}-date" name="date" type="date" required></label><label for="${prefix}-time"><span data-kk="Басталу уақыты">Время начала</span><input id="${prefix}-time" name="time" type="time" step="60" required></label><label for="${prefix}-duration"><span data-kk="Ұзақтығы, сағат">Длительность, часы</span><div class="duration-stepper"><button type="button" data-step="-1" aria-label="Уменьшить длительность">−</button><input id="${prefix}-duration" name="duration" type="number" min="1" max="24" step="1" value="2" required><button type="button" data-step="1" aria-label="Увеличить длительность">+</button></div></label><div class="calculator-result"><span data-kk="Барлығы">Итого</span><strong data-total>—</strong><small data-calc-rate></small></div><button class="btn calculator-submit" type="submit" disabled>${compact?'<span data-kk="Демалысты таңдау">Выбрать отдых</span>':'<span data-kk="Таңдалған уақытты брондау">Бронировать выбранное время</span>'}</button></div><div class="calculator-detail" role="status" aria-live="polite"><span data-end></span><span data-available></span></div><details class="calculator-pricing"><summary data-kk="Құн қалай есептелді?">Как рассчитана стоимость</summary><p data-packages class="calculator-packages"></p></details><p data-error class="field-error" role="alert"></p></form></div>`;
  this.form=this.querySelector('form');
  const future=RelaxValidation.venueNow(new Date(Math.ceil((Date.now()+15*60000)/(15*60000))*15*60000));
  const query=new URLSearchParams(location.search);
  this.form.elements.date.min=RelaxValidation.venueNow().date;
  this.form.elements.date.value=RelaxValidation.validDate(query.get('date'))?query.get('date'):future.date;
  this.form.elements.time.value=/^\d{2}:\d{2}$/.test(query.get('time')||'')?query.get('time'):future.time;
  const hours=Number(query.get('duration')); this.form.elements.duration.value=hours>=1&&hours<=24&&Number.isInteger(hours)?hours:2;
  this.form.addEventListener('input',()=>this.schedule());
  this.form.addEventListener('change',()=>this.schedule());
  this.querySelectorAll('[data-step]').forEach(button=>button.addEventListener('click',()=>{ const value=Number(this.form.elements.duration.value)||1; this.form.elements.duration.value=Math.max(1,Math.min(24,value+Number(button.dataset.step))); this.schedule(); }));
  this.form.addEventListener('submit',event=>{
   event.preventDefault(); if(!this.valid) return;
   const values=this.read();
   if(compact) location.href='/booking.html?'+new URLSearchParams(values);
   else openBooking(values.duration,values);
  });
  this.onLanguage=()=>this.schedule(); window.addEventListener('relax-language-change',this.onLanguage);
  this.schedule();
 }
 disconnectedCallback(){clearTimeout(this.timer);this.abort?.abort();window.removeEventListener('relax-language-change',this.onLanguage);}
 read(){return {date:this.form.elements.date.value,time:this.form.elements.time.value,duration:Number(this.form.elements.duration.value)};}
 selectDuration(value){this.form.elements.duration.value=value;this.schedule();this.scrollIntoView({behavior:'smooth',block:'center'});}
 schedule(){this.dispatchEvent(new CustomEvent('stay-selection-change',{bubbles:true,detail:this.read()}));this.valid=false;this.querySelector('[type=submit]').disabled=true;this.abort?.abort();clearTimeout(this.timer);this.querySelector('[data-total]').textContent='…';this.querySelector('[data-end]').textContent='';this.querySelector('[data-packages]').textContent='';this.querySelector('[data-calc-rate]').textContent='';this.querySelector('[data-available]').textContent=RelaxI18n.t('Проверяем доступность…');this.timer=setTimeout(()=>this.calculate(),180);}
 async calculate(){
  const values=this.read(), error=this.querySelector('[data-error]'); error.textContent='';
  const t=window.RelaxI18n?.t||((value)=>value);
  this.querySelectorAll('[aria-invalid]').forEach(input=>input.removeAttribute('aria-invalid'));
  if(!RelaxValidation.validDate(values.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(values.time)||!Number.isInteger(values.duration)||values.duration<1||values.duration>24){this.querySelector('[data-total]').textContent='—';this.querySelector('[data-end]').textContent='';this.querySelector('[data-available]').textContent='';this.querySelector('[data-packages]').textContent='';error.textContent=t('Выберите дату, время и длительность от 1 до 24 часов.');return;}
  const current=RelaxValidation.venueNow();
  if(values.date<current.date || values.date===current.date && values.time<current.time){this.querySelector('[data-total]').textContent='—';this.querySelector('[data-available]').textContent='';const field=values.date<current.date?'date':'time';this.form.elements[field].setAttribute('aria-invalid','true');error.textContent=t(field==='date'?'Нельзя выбрать прошедшую дату.':'Выберите время, которое ещё не наступило.');return;}
  this.abort=new AbortController();const signal=this.abort.signal;
  try {
   const [quote,availability]=await Promise.all([api('/api/quote?duration='+values.duration,{signal}),api('/api/availability?'+new URLSearchParams(values),{signal})]);
   if(signal.aborted)return;
   this.querySelector('[data-total]').textContent=RelaxI18n.money(quote.amount);
   this.querySelector('[data-calc-rate]').textContent=RelaxI18n.lang==='kk'?'Бүкіл сеанс үшін':'За весь сеанс';
   const end=new Date(new Date(values.date+'T'+values.time+':00+05:00').getTime()+values.duration*3600000);
   const formatted=RelaxI18n.dateTime(end);
   this.querySelector('[data-end]').textContent=RelaxI18n.lang==='kk'?`Сеанс аяқталады: ${formatted}`:`Окончание сеанса: ${formatted}`;
   const available=this.querySelector('[data-available]');available.textContent=RelaxI18n.lang==='kk'?`Бос капсулалар: ${availability.capacity} ішінен ${availability.available}`:`Свободно капсул: ${availability.available} из ${availability.capacity}`;
   available.className=availability.available?'availability-ok':'field-error';
   const hours={basic:1,standard:2,comfort:3,night:8};
   this.querySelector('[data-packages]').textContent=(RelaxI18n.lang==='kk'?'Тиімді тариф құрамы: ':'Выгодная комбинация пакетов: ')+quote.packages.map(id=>`${hours[id]} ${RelaxI18n.lang==='kk'?'сағ.':'ч.'}`).join(' + ');
   this.valid=availability.available>0;this.querySelector('[type=submit]').disabled=!this.valid;
   this.lastValues=values;
  } catch(failure){if(signal.aborted)return;this.querySelector('[data-total]').textContent='—';this.querySelector('[data-available]').textContent='';this.querySelector('[data-end]').textContent='';this.querySelector('[data-packages]').textContent='';error.textContent=t(failure.message);}
 }
}
customElements.define('stay-calculator',StayCalculator);
