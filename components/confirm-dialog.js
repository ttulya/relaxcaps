class ConfirmDialog extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `<dialog class="app-dialog confirm-dialog" aria-labelledby="confirmTitle"><h2 id="confirmTitle"></h2><p class="confirm-message"></p><form method="dialog" class="form-actions"><button class="btn btn-secondary" value="cancel">Отмена</button><button class="btn" value="confirm"></button></form></dialog>`;
    this.dialog = this.querySelector('dialog');
    this.dialog.addEventListener('close', () => { this.resolve?.(this.dialog.returnValue === 'confirm'); this.resolve = null; });
    this.dialog.addEventListener('click', event => {
      const rect = this.dialog.getBoundingClientRect();
      if (event.target === this.dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) this.dialog.close('cancel');
    });
  }
  ask(message, {title = 'Подтверждение',confirmLabel = 'Подтвердить',danger = false} = {}) {
    if (this.dialog.open) return Promise.resolve(false);
    this.querySelector('h2').textContent = title; this.querySelector('p').textContent = message;
    const button = this.querySelector('[value="confirm"]');
    button.textContent = confirmLabel; button.classList.toggle('btn-danger',danger);
    this.dialog.returnValue = ''; this.dialog.showModal();
    this.querySelector('[value="cancel"]').focus();
    return new Promise(resolve => { this.resolve = resolve; });
  }
}
customElements.define('confirm-dialog', ConfirmDialog);
function askConfirmation(message, options) {
  let component = document.querySelector('confirm-dialog');
  if (!component) { component = document.createElement('confirm-dialog'); document.body.append(component); }
  return component.ask(message,options);
}
