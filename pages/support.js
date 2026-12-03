/* Real two-way support. User supplied text is always rendered as text. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id), kk=()=>RelaxI18n.lang==='kk';
 const topics=[
  {key:'documents',title:['Командировочные документы','Іссапар құжаттары'],message:['Здравствуйте! Помогите оформить справку о проживании для возмещения расходов на работе. Подскажите, какие данные нужны.','Сәлеметсіз бе! Жұмыс орнында шығындарды өтеу үшін тұру анықтамасын рәсімдеуге көмектесіңіз. Қандай деректер керек?']},
  {key:'recovery',title:['Потерян доступ к аккаунту','Аккаунтқа кіре алмаймын'],message:['Здравствуйте! Я потерял(а) пароль и резервный код. Помогите восстановить доступ. Готов(а) подтвердить личность и получить временный код.','Сәлеметсіз бе! Құпиясөз бен резервтік кодты жоғалттым. Аккаунтқа кіруді қалпына келтіруге көмектесіңіз. Жеке басымды растап, уақытша код алуға дайынмын.']},
  {key:'booking',title:['Помощь с бронированием','Брондауға көмек'],message:['Здравствуйте! Помогите выбрать время и оформить бронирование капсулы.','Сәлеметсіз бе! Уақытты таңдап, капсуланы брондауға көмектесіңіз.']}
 ];
 let user=null,admin=false,thread=null,messages=[],inbox=[],busy=false,refreshing=false,drafting=false,version=0,lastRender='',issued=null,searchTimer;
 function bi(el,ru,kz){el.dataset.kk=kz;el.textContent=ru;RelaxI18n.translate(el);}
 function error(value=''){$('supportError').textContent=value;}
 const route=id=>admin?'/api/admin/support/'+encodeURIComponent(id):'/api/support/threads/'+encodeURIComponent(id);
 function formVisible(){drafting=true;$('conversationTitle').removeAttribute('data-user-content');$('newThreadForm').hidden=false;$('activeConversation').hidden=true;$('emptyConversation').hidden=true;thread=null;lastRender='';bi($('conversationTitle'),'Написать администратору','Әкімшіге жазу');$('conversationMeta').textContent='';$('closeThread').hidden=true;}
 function topic(key){const item=topics.find(t=>t.key===key)||topics[2];
  if(thread?.status==='open'){$('replyMessage').value=item.message[kk()?1:0];$('replyMessage').focus();}
  else {formVisible();$('supportSubject').value=item.title[kk()?1:0];$('supportFirstMessage').value=item.message[kk()?1:0];$('supportName').focus();}
 }
 function buildTopics(){const fragment=document.createDocumentFragment();for(const item of topics){const b=document.createElement('button');b.type='button';b.dataset.topic=item.key;b.innerHTML='<span></span><i aria-hidden="true">↗</i>';bi(b.firstElementChild,...item.title);b.addEventListener('click',()=>topic(item.key));fragment.append(b);}$('topicButtons').replaceChildren(fragment);}
 function buildTemplates(){const list=admin?[
  ['Здравствуйте! Я помогу разобраться. Уточните, пожалуйста, номер бронирования и ваш вопрос.','Сәлеметсіз бе! Мәселені шешуге көмектесемін. Брондау нөмірін және сұрағыңызды нақтылаңыз.'],
  ['Для справки о проживании укажите номер бронирования, название работодателя и реквизиты командировки, если они нужны.','Тұру анықтамасы үшін брондау нөмірін, жұмыс берушінің атауын және қажет болса іссапар деректерін жазыңыз.'],
  ['Для временного кода сначала нужно подтвердить вашу личность по уже имеющимся данным. Пароль администратора или ваш старый пароль сообщать в чат не нужно.','Уақытша код алу үшін алдымен бұрыннан бар деректер бойынша жеке басыңызды растау қажет. Әкімшінің немесе өзіңіздің ескі құпиясөзіңізді чатқа жібермеңіз.']
 ]:[['Спасибо за помощь!','Көмегіңізге рақмет!'],...topics.map(t=>t.message)];
 const labels=admin?[['Уточнить детали','Мәліметтерді нақтылау'],['Документы','Құжаттар'],['Проверка личности','Жеке басын растау']]:[['Спасибо','Рақмет'],...topics.map(t=>t.title)];
 $('replyTemplates').replaceChildren(...list.map((pair,i)=>{const b=document.createElement('button');b.type='button';bi(b,...labels[i]);b.addEventListener('click',()=>{$('replyMessage').value=pair[kk()?1:0];$('replyMessage').focus();});return b;}));}
 function renderHistory(force=false){if(!thread)return;
  const signature=thread.id+'|'+thread.status+'|'+messages.map(m=>m.id).join(',')+'|'+RelaxI18n.lang;
  if(!force&&signature===lastRender)return;
  const box=$('supportMessages'),nearBottom=box.scrollHeight-box.scrollTop-box.clientHeight<80,previous=box.scrollTop,changedThread=!lastRender.startsWith(thread.id+'|');lastRender=signature;
  const fragment=document.createDocumentFragment();
  for(const m of messages){const item=document.createElement('article');item.className='support-message '+(m.senderRole==='admin'?'from-admin':'from-guest');const heading=document.createElement('div');heading.className='support-message-meta';
    const who=document.createElement('b');bi(who,m.senderRole==='admin'?'Администратор':thread.name,m.senderRole==='admin'?'Әкімші':thread.name);if(m.senderRole!=='admin')who.setAttribute('data-user-content','');
    const time=document.createElement('time');time.dateTime=m.createdAt;time.textContent=RelaxI18n.dateTime(m.createdAt);heading.append(who,time);
    const body=document.createElement('p');body.setAttribute('data-user-content','');body.textContent=m.body;item.append(heading,body);fragment.append(item);
  }box.replaceChildren(fragment);box.scrollTop=changedThread||nearBottom?box.scrollHeight:previous;
 }
 function renderThread(){if(!thread)return;$('newThreadForm').hidden=true;$('activeConversation').hidden=false;$('emptyConversation').hidden=true;$('closeThread').hidden=false;
  $('conversationTitle').setAttribute('data-user-content','');$('conversationTitle').textContent=thread.subject;
  $('conversationMeta').setAttribute('data-user-content','');$('conversationMeta').textContent=(admin?[thread.name,thread.login?('@'+thread.login):'',thread.contact].filter(Boolean).join(' · ')+' · ':'')+(kk()?(thread.status==='open'?'Ашық диалог':'Диалог аяқталды'):(thread.status==='open'?'Открытый диалог':'Диалог завершён'));
  bi($('closeThread'),thread.status==='open'?'Вопрос решён':'Открыть снова',thread.status==='open'?'Мәселе шешілді':'Қайта ашу');$('closeThread').hidden=!admin&&thread.status==='closed';
  $('replyForm').hidden=thread.status==='closed';$('threadClosed').hidden=thread.status!=='closed';$('newQuestion').hidden=admin;
  $('supportRecovery').hidden=!admin||thread.status==='closed';renderHistory();
 }
 function renderInbox(){const fragment=document.createDocumentFragment();for(const item of inbox){const button=document.createElement('button');button.type='button';button.className='support-inbox-item';button.setAttribute('aria-pressed',String(item.id===thread?.id));
  const top=document.createElement('div'),name=document.createElement('strong'),badge=document.createElement('span');name.textContent=item.name;name.setAttribute('data-user-content','');badge.className='support-unread';badge.textContent=item.unread?String(item.unread):item.status==='closed'?'✓':'';badge.hidden=!badge.textContent;top.append(name,badge);
  const subject=document.createElement('span');subject.className='support-inbox-subject';subject.setAttribute('data-user-content','');subject.textContent=item.subject;
  const preview=document.createElement('p');preview.setAttribute('data-user-content','');preview.textContent=item.lastMessage;const time=document.createElement('time');time.textContent=RelaxI18n.dateTime(item.updatedAt);button.append(top,subject,preview,time);button.addEventListener('click',()=>openThread(item.id));fragment.append(button);
 }if(!inbox.length){const p=document.createElement('p');p.className='support-inbox-empty';bi(p,'Обращений пока нет.','Әзірше сұрақтар жоқ.');fragment.append(p);}$('inboxList').replaceChildren(fragment);}
 async function loadInbox(){inbox=await api('/api/admin/support?'+new URLSearchParams({q:$('inboxSearch').value.trim(),status:$('inboxStatus').value}));renderInbox();}
 async function openThread(id){const requestVersion=++version;error();try{const result=await api(route(id));if(requestVersion!==version)return;thread=result.thread;messages=result.messages;issued=null;$('issuedCode').hidden=true;$('supportCodeForm').reset();$('supportCodeLogin').value=thread.login||'';$('replyMessage').value='';renderThread();renderInbox();await api(route(id)+'/read',{method:'POST'});if(matchMedia('(max-width:800px)').matches)$('activeConversation').scrollIntoView({behavior:'smooth',block:'start'});}catch(e){error(e.message);}}
 async function refresh(){if(refreshing||busy||document.hidden||(!admin&&drafting))return;refreshing=true;try{if(admin)await loadInbox();const activeId=thread?.id;const result=admin?(activeId?await api(route(activeId)):null):await api('/api/support/thread');if(result?.thread&&(!admin||thread?.id===activeId)){thread=result.thread;messages=result.messages;renderThread();if(activeId&&document.hasFocus())await api(route(thread.id)+'/read',{method:'POST'});}
  bi($('connectionStatus'),'Ответы обновляются автоматически','Жауаптар автоматты түрде жаңарады');
 }catch{bi($('connectionStatus'),'Связь прервалась. Повторим обновление автоматически.','Байланыс үзілді. Автоматты түрде қайта қосыламыз.');}finally{refreshing=false;}}
 $('newThreadForm').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;$('createThread').disabled=true;error();try{const result=await api('/api/support/thread',{method:'POST',body:JSON.stringify({name:$('supportName').value,login:$('supportLogin').value,contact:$('supportContact').value,subject:$('supportSubject').value,message:$('supportFirstMessage').value})});drafting=false;thread=result.thread;messages=result.messages;renderThread();}catch(ex){error(ex.message);}finally{busy=false;$('createThread').disabled=false;}});
 $('replyForm').addEventListener('submit',async e=>{e.preventDefault();if(busy||!thread)return;busy=true;$('sendReply').disabled=true;error();const id=thread.id,body=$('replyMessage').value;try{await api(route(id)+'/messages',{method:'POST',body:JSON.stringify({message:body})});if(thread?.id===id)$('replyMessage').value='';}catch(ex){error(ex.message);}finally{busy=false;$('sendReply').disabled=false;}await refresh();});
 $('closeThread').addEventListener('click',async()=>{if(!thread||busy)return;busy=true;error();try{await api(route(thread.id),{method:'PATCH',body:JSON.stringify({status:thread.status==='open'?'closed':'open'})});}catch(e){error(e.message);}finally{busy=false;}await refresh();});
 $('newQuestion').addEventListener('click',formVisible);
 $('inboxSearch').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>loadInbox().catch(e=>error(e.message)),300);});
 $('inboxAdvanced').addEventListener('click',()=>{const open=$('inboxFilters').hidden;$('inboxFilters').hidden=!open;$('inboxAdvanced').setAttribute('aria-expanded',String(open));});
 $('inboxStatus').addEventListener('change',()=>loadInbox().catch(e=>error(e.message)));$('refreshInbox').addEventListener('click',()=>refresh());
 $('supportCodeForm').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;if(button.disabled||!thread)return;button.disabled=true;error();try{issued=await api('/api/admin/recovery-code',{method:'POST',body:JSON.stringify({login:$('supportCodeLogin').value.trim(),password:$('supportAdminPassword').value,identityVerified:$('supportVerified').checked,verificationNote:$('supportVerification').value.trim()})});$('supportCodeValue').textContent=issued.code;$('supportCodeExpiry').textContent=(kk()?'Жарамдылық мерзімі: ':'Действует до: ')+RelaxI18n.dateTime(issued.expiresAt);$('issuedCode').hidden=false;}catch(ex){error(ex.message);}finally{$('supportAdminPassword').value='';button.disabled=false;}});
 $('insertSupportCode').addEventListener('click',()=>{if(!issued)return;if(new Date(issued.expiresAt).getTime()<=Date.now()){error(kk()?'Кодтың мерзімі өтті. Жаңа код алыңыз.':'Срок кода истёк. Выдайте новый код.');return;}$('replyMessage').value=kk()?`Жеке басыңыз расталды. Логин: ${issued.login}\nУақытша код: ${issued.code}\nКод ${RelaxI18n.dateTime(issued.expiresAt)} дейін жарамды және бір рет қолданылады.\nҚалпына келтіру беті: /profile.html?mode=admin-code`:`Личность подтверждена. Логин: ${issued.login}\nВаш временный код: ${issued.code}\nДействует до ${RelaxI18n.dateTime(issued.expiresAt)}, используется один раз.\nВведите его в форме «Код администратора»: /profile.html?mode=admin-code`;$('replyMessage').focus();});
 window.addEventListener('relax-language-change',()=>{buildTopics();buildTemplates();renderInbox();renderThread();});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
 async function init(){buildTopics();buildTemplates();try{user=(await api('/api/auth/me')).user;admin=Boolean(user?.isAdmin);$('guestSidebar').hidden=admin;$('adminSidebar').hidden=!admin;$('supportShell').classList.toggle('is-admin',admin);buildTemplates();
  if(admin){$('emptyConversation').hidden=false;bi($('supportIntro'),'Отвечайте гостям, помогайте с документами и восстановлением доступа.','Қонақтарға жауап беріп, құжаттар мен аккаунтқа кіруге көмектесіңіз.');await loadInbox();if(inbox.length)await openThread(inbox[0].id);}
  else {if(user){$('supportName').value=`${user.firstName} ${user.lastName}`;$('supportLogin').value=user.login;$('supportName').readOnly=true;$('supportLogin').readOnly=true;}const result=await api('/api/support/thread');if(result.thread){thread=result.thread;messages=result.messages;renderThread();}else {formVisible();const key=new URLSearchParams(location.search).get('topic');if(key)topic(key);}}
 }catch(e){error(e.message);if(!admin)formVisible();}setInterval(refresh,admin?9000:5000);}
 init();
})();
