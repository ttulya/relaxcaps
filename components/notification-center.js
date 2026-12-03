class NotificationCenter extends HTMLElement {
  connectedCallback() { this.classList.add('notifications'); this.setAttribute('aria-label','Уведомления'); }
  show(message, type = 'info') {
    const item = document.createElement('div');
    const titles = {success:'Готово',error:'Ошибка',warning:'Внимание',info:'Информация'};
    if (!titles[type]) type = 'info';
    item.className = 'notification notification-'+type;
    item.setAttribute('role',type === 'error' ? 'alert' : 'status');
    const content = document.createElement('div');
    const title = document.createElement('strong'); title.textContent = titles[type];
    const text = document.createElement('p'); text.textContent = message;
    const close = document.createElement('button'); close.type = 'button'; close.textContent = '×'; close.setAttribute('aria-label','Закрыть уведомление');
    content.append(title,text); item.append(content,close); this.append(item);
    const remove = () => item.remove();
    close.addEventListener('click',remove);
    // Ошибки остаются видимыми до закрытия пользователем.
    if (type !== 'error') { let timer = setTimeout(remove,7000); item.addEventListener('mouseenter',() => clearTimeout(timer)); }
    while (this.children.length > 4) this.firstElementChild.remove();
  }
}
customElements.define('notification-center', NotificationCenter);
function notify(message, type = 'info') {
  let center = document.querySelector('notification-center');
  if (!center) { center = document.createElement('notification-center'); document.body.append(center); }
  center.show(message,type);
}
