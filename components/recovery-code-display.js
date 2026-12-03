class RecoveryCodeDisplay extends HTMLElement {
  connectedCallback() {
    this.innerHTML=`<dialog class="app-dialog" aria-labelledby="recoveryCodeTitle"><h2 id="recoveryCodeTitle">Код восстановления</h2><p class="recovery-owner"></p><p>Код показывается один раз. Сохраните его в надёжном месте: он позволит задать новый пароль.</p><code class="recovery-code" tabindex="0"></code><p class="recovery-expiry muted"></p><div class="form-actions"><button type="button" class="btn btn-secondary" data-copy>Скопировать</button><button type="button" class="btn" data-close>Я сохранил код</button></div></dialog>`;
    this.dialog=this.querySelector('dialog');
    this.querySelector('[data-close]').addEventListener('click',()=>this.dialog.close());
    this.dialog.addEventListener('close',()=>{this.querySelector('code').textContent='';});
    this.querySelector('[data-copy]').addEventListener('click',async()=>{
      try {await navigator.clipboard.writeText(this.querySelector('code').textContent);this.querySelector('[data-copy]').textContent='Скопировано';}
      catch {this.querySelector('.recovery-expiry').textContent='Выделите код и скопируйте его вручную.';}
    });
  }
  show({code,login,expiresAt=null}) {
    this.querySelector('.recovery-owner').textContent='Аккаунт: '+login;
    this.querySelector('code').textContent=code;
    this.querySelector('[data-copy]').textContent='Скопировать';
    this.querySelector('.recovery-expiry').textContent=expiresAt?'Действует 30 минут, до '+new Intl.DateTimeFormat('ru',{timeZone:'Asia/Qyzylorda',hour:'2-digit',minute:'2-digit'}).format(new Date(expiresAt))+'. Передайте код пользователю лично.':'Код действует до первого использования или создания нового кода.';
    this.dialog.showModal();
  }
}
customElements.define('recovery-code-display',RecoveryCodeDisplay);
