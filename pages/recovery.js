el('forgotPassword').addEventListener('click',event=>{event.preventDefault();setMode('reset');el('recoveryEmail').focus();});
el('resetForm').addEventListener('input',event=>{event.target.removeAttribute('aria-invalid');el('resetMessage').textContent='';});
el('resetForm').addEventListener('submit',async event=>{
  event.preventDefault(); const button=event.submitter;
  if(button?.disabled) return;
  const body={source:mode==='admin-code'?'admin':'backup',login:el('resetLogin').value.trim(),code:el('resetCode').value.trim(),password:el('resetPassword').value,passwordConfirm:el('resetPasswordConfirm').value};
  let error='',field;
  if(!body.login) {error='Введите логин аккаунта.';field=el('resetLogin');}
  else if(!/^[a-f0-9]{32}$/i.test(body.code.replace(/[\s-]/g,''))) {error='Введите код восстановления целиком: четыре группы по 8 символов.';field=el('resetCode');}
  else if(body.password.length<8||body.password.length>128||!/\p{L}/u.test(body.password)||!/[0-9]/.test(body.password)) {error='Пароль: 8–128 символов, минимум одна буква и одна цифра.';field=el('resetPassword');}
  else if(body.password!==body.passwordConfirm) {error='Пароли не совпадают.';field=el('resetPasswordConfirm');}
  if(error) {el('resetMessage').textContent=error;field.setAttribute('aria-invalid','true');field.focus();return;}
  if(button) button.disabled=true;
  el('resetMessage').textContent='';
  try {
    const result=await api('/api/auth/reset-password',{method:'POST',body:JSON.stringify(body)});
    user=null;localStorage.removeItem('user');setMode('login');el('authLogin').value=body.login;
    notify(result.message,'success');el('authPass').focus();
  } catch(error) {el('resetMessage').textContent=error.message;}
  finally {if(button) button.disabled=false;}
});
el('recoveryCodeForm').addEventListener('submit',async event=>{
  event.preventDefault();const button=event.submitter;
  if(button?.disabled) return;
  if(button) button.disabled=true;
  el('ownRecoveryMessage').textContent='';
  try {
    const result=await api('/api/auth/recovery-code',{method:'POST',body:JSON.stringify({password:el('recoveryCurrentPassword').value})});
    el('profileRecoveryCode').show(result);
  } catch(error) {el('ownRecoveryMessage').textContent=error.message;}
  finally {el('recoveryCurrentPassword').value='';if(button) button.disabled=false;}
});
el('recoveryCurrentPassword').addEventListener('input',()=>{el('ownRecoveryMessage').textContent='';});

let recoveryRetryAt = 0;
function updateRetryCountdown() {
  const seconds = Math.max(0,Math.ceil((recoveryRetryAt-Date.now())/1000));
  el('resendRecoveryEmail').disabled = seconds > 0;
  el('resendCountdown').textContent = seconds ? `Повторная отправка через ${seconds} сек.` : '';
}
async function requestEmailCode(email) {
  const result = await api('/api/auth/forgot-password',{method:'POST',body:JSON.stringify({email,lang:RelaxI18n.lang})});
  recoveryRetryAt = Date.now()+(result.retryAfter || 60)*1000;
  setMode('email-code');
  el('emailResetAddress').value = email;
  el('emailSentNotice').textContent = result.message;
  updateRetryCountdown(); el('emailResetCode').focus();
}
el('emailRequestForm').addEventListener('submit',async event => {
  event.preventDefault(); const button = el('sendRecoveryEmail'); if (button.disabled) return;
  button.disabled = true; button.textContent = 'Отправляем…'; el('emailRequestMessage').textContent = '';
  try { await requestEmailCode(el('recoveryEmail').value.trim()); }
  catch(error) { el('emailRequestMessage').textContent = error.message; }
  finally { button.disabled = false; button.textContent = 'Отправить код на почту'; }
});
el('alreadyHaveEmailCode').addEventListener('click',() => {
  const email = el('recoveryEmail').value.trim(); setMode('email-code'); el('emailResetAddress').value = email;
  el('emailSentNotice').textContent = 'Вставьте код из последнего письма RelaxCaps. Если письма нет, проверьте «Спам».';
  updateRetryCountdown(); el(email ? 'emailResetCode' : 'emailResetAddress').focus();
});
el('resendRecoveryEmail').addEventListener('click',async() => {
  const button = el('resendRecoveryEmail'); if (button.disabled) return;
  if (!el('emailResetAddress').reportValidity()) return;
  button.disabled = true;
  try { await requestEmailCode(el('emailResetAddress').value.trim()); }
  catch(error) { el('emailResetMessage').textContent = error.message; }
  finally { updateRetryCountdown(); }
});
setInterval(updateRetryCountdown,1000);
el('emailResetForm').addEventListener('submit',async event => {
  event.preventDefault(); const button = event.submitter; if (button.disabled) return;
  const body = {email:el('emailResetAddress').value.trim(),code:el('emailResetCode').value.trim(),password:el('emailResetPassword').value,passwordConfirm:el('emailResetConfirm').value};
  if (!/^(?:[0-9]{6}|[a-f0-9]{32})$/i.test(body.code.replace(/[\s-]/g,''))) { el('emailResetMessage').textContent = RelaxI18n.lang==='kk' ? 'Хаттағы 6 цифрдан тұратын кодты енгізіңіз.' : 'Введите код из 6 цифр из письма.'; el('emailResetCode').focus(); return; }
  if (body.password !== body.passwordConfirm) { el('emailResetMessage').textContent = 'Пароли не совпадают.'; el('emailResetConfirm').focus(); return; }
  button.disabled = true; el('emailResetMessage').textContent = '';
  try {
    const result = await api('/api/auth/reset-email-password',{method:'POST',body:JSON.stringify(body)});
    user = null; localStorage.removeItem('user'); el('emailResetForm').reset(); setMode('login');
    el('authMessage').textContent = ''; notify(result.message,'success'); el('authLogin').focus();
  } catch(error) { el('emailResetMessage').textContent = error.message; }
  finally { button.disabled = false; }
});
el('emailSettingsForm').addEventListener('submit',async event => {
  event.preventDefault(); const button = event.submitter; if (button.disabled) return;
  button.disabled = true; el('emailSettingsMessage').textContent = '';
  try {
    const data = await api('/api/auth/email',{method:'PATCH',body:JSON.stringify({email:el('profileEmail').value.trim(),password:el('emailCurrentPassword').value})});
    user = data.user; localStorage.setItem('user',JSON.stringify(user)); await renderProfile(); notify(data.message,'success');
  } catch(error) { el('emailSettingsMessage').textContent = error.message; }
  finally { el('emailCurrentPassword').value = ''; button.disabled = false; }
});
document.querySelectorAll('#authPass,#resetPassword,#emailResetPassword').forEach(input => {
  const wrap = document.createElement('div'); wrap.className = 'password-field'; input.before(wrap); wrap.append(input);
  const button = document.createElement('button'); button.type = 'button'; button.className = 'password-toggle'; button.textContent = 'Показать'; button.setAttribute('aria-label','Показать пароль');
  button.addEventListener('click',() => { const visible = input.type === 'password'; input.type = visible ? 'text' : 'password'; button.textContent = visible ? 'Скрыть' : 'Показать'; button.setAttribute('aria-label',button.textContent+' пароль'); button.setAttribute('aria-pressed',String(visible)); });
  wrap.append(button);
});

