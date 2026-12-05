// ── LUXURY MOTION SYSTEM — desktop interactivity (presentation only) ──
(function () {
  var isAdminApp = typeof IS_ADMIN_APP !== 'undefined' && IS_ADMIN_APP;
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var splashEl = document.getElementById('splash');
  // Repeat visit or reduced motion → skip splash entirely (before first paint).
  if (!isAdminApp && splashEl && (reduceMotion || sessionStorage.getItem('bangs_intro_v3'))) {
    splashEl.style.display = 'none';
  }
  // First visit this session → hold hero choreography until the splash lifts.
  if (!isAdminApp && splashEl && !reduceMotion && !sessionStorage.getItem('bangs_intro_v3')) {
    document.documentElement.classList.add('intro-live');
  }
  if (isAdminApp) return;
  if (reduceMotion) return;
  var finePointer = window.matchMedia && matchMedia('(pointer:fine)').matches;

  // 1) Micro-parallax — hero inner drifts a whisper on scroll (desktop only)
  function initHeroParallax() {
    if (!finePointer) return;
    if (window.innerWidth < 900) return;
    var hero = document.querySelector('.hp-hero');
    var inner = document.querySelector('.hp-hero-inner');
    if (!hero || !inner) return;
    var ticking = false;
    function update() {
      ticking = false;
      var r = hero.getBoundingClientRect();
      var vh = window.innerHeight || document.documentElement.clientHeight;
      if (r.bottom < -40 || r.top > vh + 40) return;
      var p = Math.max(0, Math.min(vh - r.top, 520)) / 520;
      var y = Math.round(p * 24 * 100) / 100;
      inner.style.transform = 'translate3d(0,' + y + 'px,0)';
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    }, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    update();
  }

  // 2) Magnetic CTA — desktop only, 5–8px follow + gentle scale
  function initMagneticCta() {
    if (!finePointer) return;
    var btn = document.querySelector('.hp-cta');
    if (!btn) return;
    var rad = 8;
    // Release the entrance-animation fill once the hero has settled, so the
    // magnetic inline transform can take over (presentation only).
    setTimeout(function () {
      if (btn) btn.style.animation = 'none';
    }, 1700);
    btn.addEventListener('mousemove', function (e) {
      var r = btn.getBoundingClientRect();
      var dx = e.clientX - (r.left + r.width / 2);
      var dy = e.clientY - (r.top + r.height / 2);
      var dist = Math.sqrt(dx * dx + dy * dy);
      var ease = 1 - Math.min(1, dist / 240) * 0.45; // soften far from centre
      var mx = Math.max(-rad, Math.min(rad, dx * 0.16 * ease));
      var my = Math.max(-rad, Math.min(rad, dy * 0.16 * ease));
      btn.style.animation = 'none';
      btn.style.transition = 'transform .08s cubic-bezier(.16,1,.3,1), box-shadow .25s cubic-bezier(.4,0,.2,1), background .25s cubic-bezier(.4,0,.2,1), color .2s, border-color .25s';
      btn.style.transform = 'translate3d(' + mx.toFixed(2) + 'px,' + my.toFixed(2) + 'px,0) scale(1.02)';
    });
    btn.addEventListener('mouseleave', function () {
      btn.style.transition = '';
      btn.style.transform = '';
    });
  }

  // 3) Cursor — soft neutral reticle that follows the pointer (desktop)
  function initLuxCursor() {
    if (!finePointer) return;
    var cursor = document.createElement('div');
    cursor.className = 'lux-cursor';
    document.body.appendChild(cursor);
    var tx = 0, ty = 0, x = 0, y = 0, moved = false;
    var hotSelector = '.hp-cta, .btn-primary, .btn-next, .btn-back, .svc-card, .svc-tab, .barber-card, .slot, .cal-day, .cal-nav button, .product-card, .product-order-btn, .nav-item, .contact-card, .lux-cal-btn, .lux-review-link, .lux-alert-btn, a, button';
    window.addEventListener('mousemove', function (e) {
      tx = e.clientX; ty = e.clientY;
      if (!moved) { moved = true; cursor.style.opacity = '1'; }
    }, { passive: true });
    document.addEventListener('mouseover', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest(hotSelector)) cursor.classList.add('cursor-hot');
    });
    document.addEventListener('mouseout', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest(hotSelector)) cursor.classList.remove('cursor-hot');
    });
    (function loop() {
      x += (tx - x) * 0.22;
      y += (ty - y) * 0.22;
      cursor.style.setProperty('--cx', x.toFixed(2) + 'px');
      cursor.style.setProperty('--cy', y.toFixed(2) + 'px');
      requestAnimationFrame(loop);
    })();
  }

  initHeroParallax();
  initMagneticCta();
  initLuxCursor();
})();

