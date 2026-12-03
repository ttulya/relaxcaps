let allReviews = [];
let reviewFilters = {};
function loadReviews() {
  try {
    const saved = JSON.parse(localStorage.getItem('reviews') || '[]');
    allReviews = Array.isArray(saved) ? saved.filter(item => item && typeof item.text === 'string' && Number.isInteger(Number(item.score)) && Number(item.score) >= 1 && Number(item.score) <= 5) : [];
    renderReviews();
  } catch { allReviews = []; renderReviews(); notify('Не удалось прочитать сохранённые отзывы.','error'); }
}
function renderReviews() {
  const rows = RelaxData.filterReviews(allReviews,reviewFilters);
  document.getElementById('reviewCount').textContent = `Найдено: ${rows.length} из ${allReviews.length}`;
  document.getElementById('reviewsList').innerHTML = rows.length ? rows.map(r => `<article class="review-item"><div class="review-header"><span class="review-name">${escapeHtml(r.name || 'Гость')}</span><span class="review-date">${escapeHtml(r.date || '')}</span></div><div class="review-stars" aria-label="Оценка ${Number(r.score)} из 5">${'★'.repeat(Number(r.score))}</div><p class="review-text">${escapeHtml(r.text)}</p></article>`).join('') : `<p class="empty-state">${allReviews.length ? 'По вашему запросу ничего не найдено. Измените фильтры.' : 'Пока нет отзывов. Оставьте первый!'}</p>${!allReviews.length?'<p><a class="text-link" href="#reviewForm" data-kk="Пікір жазу">Написать отзыв →</a></p>':''}`;
  RelaxI18n.translate(document.getElementById('reviewCount'));
  RelaxI18n.translate(document.getElementById('reviewsList'));
}
document.getElementById('reviewFilters').addEventListener('filters-change',event => { reviewFilters = event.detail; renderReviews(); });
document.getElementById('reviewForm').addEventListener('submit',async event => {
  event.preventDefault(); const textInput = document.getElementById('reviewText'); const scoreInput = document.getElementById('reviewScore');
  const text = textInput.value.trim(); const score = Number(scoreInput.value); const message = document.getElementById('reviewError');
  if (!text || text.length > 2000 || !Number.isInteger(score) || score < 1 || score > 5) {
    message.textContent = !text ? 'Напишите текст отзыва.' : text.length > 2000 ? 'Отзыв должен содержать не больше 2000 символов.' : 'Выберите оценку от 1 до 5.';
    textInput.setAttribute('aria-invalid',String(!text || text.length > 2000)); notify(message.textContent,'warning'); return;
  }
  const button = event.submitter; if (button) button.disabled = true;
  try {
    const {user} = await api('/api/auth/me');
    const saved = JSON.parse(localStorage.getItem('reviews') || '[]');
    if (!Array.isArray(saved)) throw new Error('Не удалось прочитать отзывы.');
    saved.push({text,score,name:user ? [user.firstName,user.lastName].join(' ').trim() : 'Гость',date:RelaxValidation.venueNow().date});
    localStorage.setItem('reviews',JSON.stringify(saved)); textInput.value = ''; message.textContent = ''; textInput.removeAttribute('aria-invalid'); loadReviews();
    notify('Ваш отзыв сохранён.','success');
  } catch(error) { message.textContent = error.message; notify(error.message,'error'); }
  finally { if (button) button.disabled = false; }
});
document.getElementById('reviewText').addEventListener('input',event => { event.target.removeAttribute('aria-invalid'); document.getElementById('reviewError').textContent = ''; });
document.getElementById('reviewForm').addEventListener('reset',() => {
  document.getElementById('reviewText').removeAttribute('aria-invalid');
  document.getElementById('reviewError').textContent = '';
});
loadReviews();
window.addEventListener('relax-language-change',renderReviews);
