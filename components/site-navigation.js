class SiteNavigation extends HTMLElement {
  connectedCallback() {
    const links = [['index.html','Главная'],['capsule.html','3D-капсула'],['profile.html','Личный кабинет'],['booking.html','Бронирование'],['reviews.html','Отзывы и оценки'],['contact.html','Контакты'],['support.html','Поддержка']];
    if (location.pathname === '/admin.html') links.push(['admin.html','Админ-панель']);
    const current = location.pathname.split('/').pop() || 'index.html';
    this.innerHTML = `<button class="menu-backdrop" type="button" aria-label="Закрыть меню" hidden></button><aside class="side-menu" id="siteMenu" inert><nav aria-label="Основное меню">${links.map(([href,label]) => `<a href="/${href}" ${current === href ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav></aside>`;
    this.querySelector('.menu-backdrop').addEventListener('click', () => this.toggle(false));
    this.querySelectorAll('a').forEach(link => link.addEventListener('click', () => this.toggle(false)));
    this.addEventListener('keydown', event => {
      if (event.key === 'Tab') {
        const links = [...this.querySelectorAll('a')];
        if ((!event.shiftKey && document.activeElement === links.at(-1)) || (event.shiftKey && document.activeElement === links[0])) {
          event.preventDefault(); (event.shiftKey ? links.at(-1) : links[0]).focus();
        }
      }
    });
    this.onEscape = event => { if (event.key === 'Escape' && this.hasAttribute('open')) this.toggle(false); };
    document.addEventListener('keydown', this.onEscape);
  }
  disconnectedCallback() { document.removeEventListener('keydown',this.onEscape); }
  toggle(open = !this.hasAttribute('open')) {
    this.toggleAttribute('open',open);
    this.querySelector('aside').inert = !open;
    this.querySelector('.menu-backdrop').hidden = !open;
    const button = document.querySelector('.menu-button');
    button?.setAttribute('aria-expanded',String(open));
    button?.setAttribute('aria-label',open ? 'Закрыть меню' : 'Открыть меню');
    if (open) this.querySelector('a[aria-current]')?.focus();
    else button?.focus();
  }
}
customElements.define('site-navigation', SiteNavigation);
