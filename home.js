/* ============================================================
   BANGS · home.js — presentation only
   1) Hero scroll scene: wordmark scales down & rises (one deliberate
      scroll-linked moment; rAF, no libraries).
   2) Team renderer: reads the existing BARBERS data (refreshed by
      app logic from barbers_config) and renders the barber strip.
   The Supabase queries, booking logic and business rules are untouched.
   ============================================================ */
(function () {
  'use strict';
  const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── 1. Hero scroll scene ─────────────────────────────── */
  function heroScene() {
    const hero = document.querySelector('.bn-hero');
    const mark = document.getElementById('bn-wordmark');
    if (!hero || !mark || mark.dataset.sceneBound) return;
    mark.dataset.sceneBound = '1';
    if (REDUCED) return;
    const kicker = hero.querySelector('.bn-hero-kicker');
    const fades = hero.querySelectorAll('.bn-hero-fade:not(.bn-hero-kicker)');
    let ticking = false;

    const update = () => {
      ticking = false;
      const vh = window.innerHeight || 1;
      const extra = Math.max(1, hero.offsetHeight - vh);
      const p = Math.min(1, Math.max(0, window.scrollY / extra));
      const scale = 1 - 0.50 * p;                 // 1 → 0.5
      const rise = -0.17 * p * vh;                // rises up
      mark.style.transform = 'translateY(' + rise.toFixed(1) + 'px) scale(' + scale.toFixed(4) + ')';
      // kicker fades first so it never collides with the rising wordmark
      if (kicker) kicker.style.opacity = Math.max(0, 1 - p / 0.16).toFixed(3);
      const fade = Math.max(0, Math.min(1, (p - 0.2) / 0.6));
      fades.forEach(el => { el.style.opacity = (1 - fade).toFixed(3); });
    };
    const onScroll = () => {
      if (!ticking) { ticking = true; requestAnimationFrame(update); }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
  }

  /* ── 2. Team strip ────────────────────────────────────── */
  const SCISSORS_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 13"/><path d="M20 4 8.12 15.88"/>' +
    '<circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/></svg>';

  function media(b, label) {
    if (b.photo) {
      return '<img src="' + b.photo + '" alt="Portrait de ' + escapeHtml(label) + '" loading="lazy" decoding="async">';
    }
    return (
      '<span class="bn-barber-ph" role="img" aria-label="Portrait de ' + escapeHtml(label) + ' (bientôt disponible)">' +
      SCISSORS_SVG + '</span>'
    );
  }

  /* ── 2. Team carousel — superposed slides, auto 2s, swipe ── */
  let tcarDetach = null;
  function slideMarkup(b) {
    const name = (b.name || '').trim();
    const speciality = (b.speciality || '').trim();
    const label = name || 'Coiffeur';
    return (
      '<figure class="bn-tcar-slide">' +
        '<div class="bn-barber-photo">' + media(b, label) + '</div>' +
        '<figcaption class="bn-barber-meta">' +
          '<div class="bn-barber-name">' + escapeHtml(name || 'Coiffeur') + '</div>' +
          (speciality ? '<div class="bn-barber-role">' + escapeHtml(speciality) + '</div>' : '') +
        '</figcaption>' +
      '</figure>'
    );
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function teamStrip() {
    const grid = document.getElementById('bn-team');
    if (!grid || grid.dataset.teamBound) return;
    grid.dataset.teamBound = '1';
    const section = grid.closest('.bn-section');
    let lastKey = '__initial__';
    let idx = 0;

    const render = () => {
      let list = [];
      try { if (typeof BARBERS !== 'undefined' && Array.isArray(BARBERS)) list = BARBERS; } catch (e) {}
      const key = JSON.stringify(list.map(b => [b.id, b.name, b.speciality, String(b.photo || '').split('?')[0]]));
      if (key === lastKey) return;
      lastKey = key;
      if (!list.length) {
        if (section) section.style.display = 'none';
        return;
      }
      const n = list.length;
      idx = Math.min(idx, n - 1);
      grid.innerHTML =
        '<div class="bn-tcar" id="bn-tcar" tabindex="0" role="group" aria-roledescription="Carrousel" aria-label="L\'équipe">' +
          '<div class="bn-tcar-frame">' + list.map(slideMarkup).join('') + '</div>' +
          '<div class="bn-tcar-foot" ' + (n < 2 ? 'hidden' : '') + '>' +
            '<div class="bn-tcar-dots" role="tablist" aria-label="Coiffeurs">' +
              list.map((_, i) => '<button class="bn-tcar-dot" data-i="' + i + '" aria-label="Coiffeur ' + (i + 1) + '"></button>').join('') +
            '</div>' +
          '</div>' +
        '</div>';
      bindCarousel(grid.querySelector('.bn-tcar'), () => list, () => idx, v => { idx = v; });
    };

    render();
    // barbers_config data lands asynchronously (refreshDynamicData) —
    // idempotent poll, cheap and read-only.
    setInterval(render, 2000);
  }

  function bindCarousel(root, getList, getIdx, setIdx) {
    if (root.dataset.tcarBound) return;
    root.dataset.tcarBound = '1';
    if (tcarDetach) { tcarDetach(); tcarDetach = null; }
    const AUTO = 2000, RESUME = 7000;
    let timer = null, paused = false, idle = null;
    const slides = () => Array.from(root.querySelectorAll('.bn-tcar-slide'));
    const dots = () => Array.from(root.querySelectorAll('.bn-tcar-dot'));

    const paint = (i, dir) => {
      const s = slides(), d = dots();
      setIdx(i);
      s.forEach((el, k) => {
        el.classList.toggle('is-on', k === i);
        el.classList.toggle('was-on', k !== i && (((k < i) === (dir !== -1)) || dir === 0));
        el.classList.remove('from-left', 'from-right');
      });
      if (dir === 1) s[i] && s[i].classList.add('from-right');
      if (dir === -1) s[i] && s[i].classList.add('from-left');
      d.forEach((el, k) => el.classList.toggle('on', k === i));
    };
    const go = (i, dir) => {
      const n = getList().length;
      if (!n) return;
      paint(((i % n) + n) % n, dir || (i > getIdx() ? 1 : -1));
    };
    const next = () => go(getIdx() + 1, 1);
    const prev = () => go(getIdx() - 1, -1);

    const stop = () => { if (timer) { clearInterval(timer); timer = null; } };
    const start = () => {
      if (REDUCED || getList().length < 2 || paused || timer) return;
      timer = setInterval(next, AUTO);
    };
    const hold = () => { paused = true; stop(); clearTimeout(idle); idle = setTimeout(() => { paused = false; start(); }, RESUME); };
    const rest = () => { clearTimeout(idle); paused = false; start(); };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stop(); else { paused = false; start(); }
    });

    /* Swipe: drag feedback, commit past 40px — presentation-only */
    const frame = root.querySelector('.bn-tcar-frame');
    let x0 = null, dragging = false, dx = 0;
    frame.addEventListener('pointerdown', e => {
      if (getList().length < 2) return;
      x0 = e.clientX; dragging = true; dx = 0;
      frame.classList.add('dragging');
      hold();
      try { frame.setPointerCapture(e.pointerId); } catch (err) {}
    });
    frame.addEventListener('pointermove', e => {
      if (!dragging) return;
      dx = e.clientX - x0;
      const cur = slides()[getIdx()];
      if (cur) cur.style.transform = 'translateX(' + (dx * 0.18) + 'px)';
      const nxt = slides()[getIdx() + (dx < 0 ? 1 : -1)];
      if (nxt && Math.abs(dx) > 8) nxt.style.opacity = String(Math.min(0.9, Math.abs(dx) / 140));
    });
    const release = () => {
      if (!dragging) return;
      dragging = false;
      frame.classList.remove('dragging');
      const s = slides();
      s.forEach(el => { el.style.transform = ''; el.style.opacity = ''; });
      if (dx <= -40) next();
      else if (dx >= 40) prev();
      else paint(getIdx(), 0);
      dx = 0;
    };
    frame.addEventListener('pointerup', release);
    frame.addEventListener('pointercancel', release);

    root.addEventListener('keydown', e => {
      if (e.key === 'ArrowRight') { e.preventDefault(); next(); hold(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); hold(); }
    });
    dots().forEach(d => d.addEventListener('click', () => go(+d.dataset.i, +d.dataset.i > getIdx() ? 1 : -1)));

    root.addEventListener('mouseenter', () => { paused = true; stop(); });
    root.addEventListener('mouseleave', rest);

    tcarDetach = () => { stop(); clearTimeout(idle); };
    paint(getIdx(), 0);
    start();
  }

  /* Page switches land at the top: legacy showPage only resets scroll
     when returning home, leaving other pages opened mid-scroll.
     Presentation-only: the routing handlers run untouched. */
  const scrollReset = () => {
    document.addEventListener('click', (e) => {
      const t = e.target && e.target.closest && e.target.closest('.nav-item, .apple-nav-link, .apple-nav-brand');
      if (!t) return;
      requestAnimationFrame(() => window.scrollTo(0, 0));
    }, true);
  };

  const boot = () => { heroScene(); teamStrip(); scrollReset(); };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
