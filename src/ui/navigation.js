// ── NAVIGATION ──
function showPage(p) {
  if (IS_ADMIN_APP && p !== 'admin') return;
  document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
  document.getElementById('page-' + p).classList.add('active');
  if (!IS_ADMIN_APP) {
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    const navEl = document.getElementById('nav-' + p);
    if (navEl) navEl.classList.add('active');
    document.querySelectorAll('.apple-nav-link[data-page], .apple-nav-brand[data-page]').forEach(el => {
      el.classList.toggle('on', el.dataset.page === p);
    });
  }
  state.page = p;
  if (p === 'reviews') loadReviews();
  if (p === 'boutique') loadProducts();
  if (p === 'booking' && state.step === 1) { renderServices(); loadBlockedDates(); }
  if (p === 'admin' && adminAuth) { loadConges(); loadCustomHours(); loadAdminProducts(); loadAdminOrders(); loadBlacklist(); }
  if (p === 'home') { loadProducts(); window.scrollTo(0,0); setupHomeReveals(); }
}

// Lightweight scroll reveal for homepage sections.
function setupHomeReveals(){
  const els = document.querySelectorAll('.rv, .rv-stagger');
  if (!('IntersectionObserver' in window)) {
    els.forEach(e => e.classList.add('is-visible'));
    return;
  }
  els.forEach(e => {
    if (e.classList.contains('is-visible')) return;
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) { en.target.classList.add('is-visible'); io.unobserve(en.target); }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -5% 0px' });
    io.observe(e);
  });
}

// ── STEPS ──
function goStep(n) {
  document.querySelectorAll('.step-content').forEach(el => el.classList.remove('active'));
  document.getElementById('step-' + n).classList.add('active');
  updateStepIndicators(n);
  state.step = n;
  if (n === 2) { loadBlockedDates(); loadAndRenderSlots(); }
  if (n === 4) { renderSummary(); }
  window.scrollTo(0,0);
}

function updateStepIndicators(current) {
  for(let i=1;i<=4;i++) {
    const ind = document.getElementById('step-ind-' + i);
    ind.classList.remove('active','done');
    if(i < current) ind.classList.add('done');
    else if(i === current) ind.classList.add('active');
    if(i < 4) {
      const line = document.getElementById('line-' + i);
      line.classList.toggle('done', i < current);
    }
  }
}

