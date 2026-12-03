async function loadHomePrices(){try{const data=await api('/api/tariffs');document.querySelectorAll('[data-home-price]').forEach(el=>{const tariff=data.tariffs.find(t=>t.hours===Number(el.dataset.homePrice));if(tariff)el.textContent=RelaxI18n.money(tariff.amount);});}catch{}}
loadHomePrices();window.addEventListener('relax-language-change',loadHomePrices);
