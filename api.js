async function api(url, options = {}) {
 let response;
 try {
  response = await fetch(url, {...options, headers: {'Accept':'application/json', 'Content-Type':'application/json', ...options.headers}});
 } catch {
  throw new Error('Не удалось связаться с сервером. Откройте сайт по адресу http://localhost:3000 и обновите страницу.');
 }
 const text = await response.text();
 let data;
 try { data = text ? JSON.parse(text) : {}; }
 catch {
  throw new Error(`Сервер вернул страницу вместо данных для «${url}». Откройте сайт по адресу http://localhost:3000 и обновите страницу.`);
 }
 if (!response.ok) {
  const error = new Error(data.error || `Ошибка сервера (${response.status})`);
  Object.assign(error,{status:response.status,code:data.code,fields:data.fields,requestId:data.requestId});
  throw error;
 }
 return data;
}
function escapeHtml(value) {
 return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
async function downloadPdf(url,{body,filename='RelaxCaps-document.pdf'}={}){
 const response=await fetch(url,{method:body?'POST':'GET',headers:{Accept:'application/pdf',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 if(!response.ok){let error;try{error=await response.json();}catch{}throw new Error(error?.error||'Не удалось сформировать PDF.');}
 if(!response.headers.get('content-type')?.includes('application/pdf'))throw new Error('Сервер вернул неверный формат документа.');
 const blob=await response.blob();const href=URL.createObjectURL(blob);const link=document.createElement('a');link.href=href;link.download=filename;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);
}
