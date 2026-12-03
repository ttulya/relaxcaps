class FilterBar extends HTMLElement {
  connectedCallback() {
    const booking = this.getAttribute('kind') !== 'review';
    const prefix=this.id||'search';
    this.innerHTML = `<form class="filter-panel search-panel" aria-label="Поиск и фильтры" novalidate>
      <div class="search-toolbar"><label class="search-field"><span class="visually-hidden">Поиск</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input type="search" name="q" placeholder="${booking ? 'Имя, телефон или ID брони' : 'Текст отзыва или имя'}" maxlength="200"></label><button class="btn btn-secondary advanced-toggle" type="button" aria-expanded="false" aria-controls="${prefix}-advanced"><span>Расширенный поиск</span><b data-filter-count hidden></b><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button><button class="text-button search-reset" type="reset" hidden>Сбросить</button></div>
      <div class="advanced-filters" id="${prefix}-advanced" hidden>
      ${booking ? `<label>Статус<select name="status"><option value="">Все статусы</option>${Object.entries(RelaxValidation.statuses).map(([value,label]) => `<option value="${value}">${label}</option>`).join('')}</select></label><label>Длительность<select name="duration"><option value="">Любая</option>${Array.from({length:24},(_,i) => `<option value="${i+1}">${i+1} ч.</option>`).join('')}</select></label>` : `<label>Оценка<select name="score"><option value="">Все оценки</option>${[5,4,3,2,1].map(n => `<option value="${n}">${n} ★</option>`).join('')}</select></label>`}
      <label>Дата с<input type="date" name="from"></label><label>Дата по<input type="date" name="to"></label>
      <label>Сортировать по<select name="sort"><option value="date">Дате</option><option value="${booking ? 'duration' : 'score'}">${booking ? 'Длительности' : 'Оценке'}</option><option value="name">Имени</option></select></label>
      <label>Порядок<select name="direction"><option value="desc">По убыванию</option><option value="asc">По возрастанию</option></select></label>
      </div><p class="field-error filter-error" role="alert"></p></form>`;
    this.form = this.querySelector('form');
    this.querySelector('.advanced-toggle').addEventListener('click',()=>{const panel=this.querySelector('.advanced-filters');panel.hidden=!panel.hidden;this.querySelector('.advanced-toggle').setAttribute('aria-expanded',String(!panel.hidden));});
    this.form.addEventListener('submit',event => { event.preventDefault(); this.emit(); });
    this.form.addEventListener('input',() => this.emit());
    this.form.addEventListener('change',() => this.emit());
    this.form.addEventListener('reset',() => requestAnimationFrame(() => this.emit()));
  }
  get value() { return Object.fromEntries(new FormData(this.form)); }
  emit() {
    const value = this.value;
    const error = RelaxValidation.validateDateRange(value.from,value.to);
    this.querySelector('.filter-error').textContent = error;
    for (const name of ['from','to']) this.form.elements[name].setAttribute('aria-invalid',String(Boolean(error)));
    const count=['status','duration','score','from','to'].filter(key=>Boolean(value[key])).length+(value.sort!=='date'?1:0)+(value.direction!=='desc'?1:0);
    const badge=this.querySelector('[data-filter-count]');badge.hidden=!count;badge.textContent=String(count);
    this.querySelector('.search-reset').hidden=!value.q&&!count;
    if (!error) this.dispatchEvent(new CustomEvent('filters-change',{bubbles:true,detail:value}));
  }
}
customElements.define('filter-bar', FilterBar);
