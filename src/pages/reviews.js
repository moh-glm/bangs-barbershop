// ── REVIEWS ──
let selectedRating = 0;

function setRating(n) {
  selectedRating = n;
  document.querySelectorAll('#star-picker span').forEach((s, i) => {
    s.textContent = i < n ? '★' : '☆';
    s.classList.toggle('on', i < n);
  });
}

async function loadReviews() {
  const { data } = await db.from('reviews').select('*').order('created_at', {ascending: false}).limit(20);
  const list = document.getElementById('reviews-list');
  if(!data || data.length === 0) {
    list.innerHTML = `<div class="empty-state"><div class="icon">⭐</div><p>Aucun avis pour le moment</p></div>`;
    return;
  }
  list.innerHTML = `<div class="reviews-list">` + data.map(r => `
    <div class="review-card">
      <div class="review-header">
        <span class="review-author">${r.client_name}</span>
        <span class="review-stars" style="color:var(--ink)">${'★'.repeat(r.rating)}${'☆'.repeat(5-r.rating)}</span>
      </div>
      ${r.barber ? `<div class="review-barber">💈 ${r.barber}</div>` : ''}
      ${r.comment ? `<div class="review-comment">${r.comment}</div>` : ''}
      <div class="review-date">${new Date(r.created_at).toLocaleDateString('fr-FR')}</div>
    </div>
  `).join('') + `</div>`;
}

document.getElementById('btn-submit-review').addEventListener('click', async () => {
  const name = document.getElementById('rev-name').value.trim();
  const barber = document.getElementById('rev-barber').value;
  const comment = document.getElementById('rev-comment').value.trim();
  if(!name || !selectedRating) {
    showToast('Entrez votre nom et une note ⚠️', 'error');
    return;
  }
  const btn = document.getElementById('btn-submit-review');
  btn.disabled = true;
  const { error } = await db.from('reviews').insert({
    client_name: name,
    rating: selectedRating,
    barber: barber || null,
    comment: comment || null
  });
  if(error) {
    showToast('Erreur!', 'error');
  } else {
    showToast('Merci pour votre avis! ⭐', 'success');
    document.getElementById('rev-name').value = '';
    document.getElementById('rev-comment').value = '';
    document.getElementById('rev-barber').value = '';
    setRating(0);
    loadReviews();
  }
  btn.disabled = false;
});

document.getElementById('nav-reviews').addEventListener('click', () => showPage('reviews'));
window.setRating = setRating;

