async function loadRate() {
 try {
  const catalog = await api('/api/tariffs');
  document.getElementById('rateText').textContent = '1 USD = '+catalog.rate.toFixed(2)+' ₸';
  ['p1','p2','p3','p4'].forEach((id,index) => { const element = document.getElementById(id); if(element) element.textContent = RelaxI18n.number(catalog.tariffs[index].amount); });
 } catch(error) { document.getElementById('rateText').textContent = 'Не удалось загрузить тарифы'; notify(error.message,'error'); }
}
loadRate();

window.addEventListener('relax-language-change',loadRate);

