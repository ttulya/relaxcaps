class SiteNavigation extends HTMLElement {
  connectedCallback() {
    const links = [['index.html','Главная'],['capsule.html','3D-капсула'],['profile.html','Личный кабинет'],['booking.html','Бронирование'],['reviews.html','Отзывы и оценки'],['contact.html','Контакты'],['support.html','Поддержка']];
    if (location.pathname === '/admin.html') links.push(['admin.html','Админ-панель']);
    const current = location.pathname.split('/').pop() || 'index.html';
    this.innerHTML = `<button class="menu-backdrop" type="button" aria-label="Закрыть меню" tabindex="-1" hidden></button><aside class="side-menu" id="siteMenu" role="dialog" aria-modal="true" aria-label="Меню сайта" inert><div class="menu-heading"><span>НАВИГАЦИЯ</span><button class="menu-close" type="button" aria-label="Закрыть меню">×</button></div><nav aria-label="Основное меню">${links.map(([href,label]) => `<a href="/${href}" ${current === href ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav></aside>`;
    this.querySelector('.menu-backdrop').addEventListener('click', () => this.toggle(false));
    this.querySelector('.menu-close').addEventListener('click',()=>this.toggle(false));
    this.querySelectorAll('a').forEach(link => link.addEventListener('click', () => this.toggle(false)));
    this.addEventListener('keydown', event => {
      if (event.key === 'Tab') {
        const controls = [...this.querySelectorAll('.side-menu a,.side-menu button')];
        if ((!event.shiftKey && document.activeElement === controls.at(-1)) || (event.shiftKey && document.activeElement === controls[0])) {
          event.preventDefault(); (event.shiftKey ? controls.at(-1) : controls[0]).focus();
        }
      }
    });
    this.onEscape = event => { if (event.key === 'Escape' && this.hasAttribute('open')) this.toggle(false); };
    document.addEventListener('keydown', this.onEscape);
  }
  disconnectedCallback() { document.removeEventListener('keydown',this.onEscape); if(this.hasAttribute('open'))this.toggle(false); }
  toggle(open = !this.hasAttribute('open')) {
    this.toggleAttribute('open',open);
    this.querySelector('aside').inert = !open;
    this.querySelector('.menu-backdrop').hidden = !open;
    document.body.classList.toggle('menu-open',open);
    if(open){
      this.blocked=new Map([...document.querySelectorAll('main,site-footer,.support-launcher')].map(element=>[element,element.inert]));
      for(const element of this.blocked.keys())element.inert=true;
    }else{for(const [element,wasInert]of this.blocked||[])element.inert=wasInert;this.blocked=null;}
    const button = document.querySelector('.menu-button');
    button?.setAttribute('aria-expanded',String(open));
    button?.setAttribute('aria-label',open ? 'Закрыть меню' : 'Открыть меню');
    if (open) (this.querySelector('a[aria-current]')||this.querySelector('.menu-close')).focus();
    else button?.focus();
  }
}
customElements.define('site-navigation', SiteNavigation);
