/* BANGS · Apple-style motion — presentation only. No data/logic changes. */
(function(){
  'use strict';
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── Smooth scroll (Lenis-style, vanilla) ── */
  function smoothScroll(){
    if (rm || !matchMedia('(pointer:fine)').matches) return;
    let target = window.scrollY, current = target, raf = null, active = false;
    const inFixed = t => !!t.closest && !!t.closest('.toast,#order-modal,#stats-mode,#tv-mode,.modal,#admin-login,#svc-sheet,.svc-sheet,#editing-modal');
    addEventListener('wheel', e => {
      if (inFixed(e.target) || e.ctrlKey) return;
      e.preventDefault();
      target = Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, target + e.deltaY));
      if (!active){ active = true; current = window.scrollY; }
      if (!raf) tick();
    }, {passive:false});
    addEventListener('scroll', e => { if (!active) target = window.scrollY; }, {passive:true});
    function tick(){
      current += (target - current) * 0.12;
      if (Math.abs(target - current) < .5){ current = target; active = false; raf = null; return; }
      window.scrollTo(0, current);
      raf = requestAnimationFrame(tick);
    }
  }

  /* ── Scroll reveals ── */
  function reveals(){
    if (!('IntersectionObserver' in window)) return;
    const apply = el => { el.removeAttribute('data-reveal'); el.removeAttribute('data-reveal-seq'); el.classList.add('in'); };
    document.querySelectorAll('[data-reveal],[data-reveal-seq]').forEach(el => {
      if (el.classList.contains('is-visible') || el.classList.contains('in')) return apply(el);
      const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target); } }), {threshold:.1, rootMargin:'0px 0px -40px 0px'});
      io.observe(el);
    });
    document.querySelectorAll('[data-reveal-seq]').forEach(el => {
      [...el.children].forEach((c,i) => c.style.transitionDelay = (i*90)+'ms');
    });
  }

  /* ── Auto-tag presentation targets (no markup edits needed) ── */
  function tag(){
    const map = [
      ['.hp-sec-head', 'data-reveal'], ['.queue-panel', 'data-reveal'],
      ['.hp-address', 'data-reveal'], ['.products-grid', 'data-reveal-seq'],
      ['.page-header', 'data-reveal'], ['.svc-grid', 'data-reveal-seq'],
      ['.barbers-list', 'data-reveal-seq'], ['.review-form', 'data-reveal'],
    ];
    map.forEach(([sel, attr]) => {
      document.querySelectorAll(sel).forEach(el => {
        if (el.closest('[data-reveal],[data-reveal-seq]') || el.classList.contains('rv') || el.classList.contains('rv-stagger')) return;
        el.setAttribute(attr, '');
      });
    });
    document.querySelectorAll('.queue-card,.product-card,.svc-card,.barber-card').forEach(el => el.classList.add('spotlight'));
  }

  /* ── Cursor spotlight ── */
  addEventListener('pointermove', e => {
    const card = e.target.closest && e.target.closest('.spotlight');
    document.querySelectorAll('.spotlight').forEach(el => {
      if (el === card){ const r = el.getBoundingClientRect(); el.style.setProperty('--mx', (e.clientX - r.left)+'px'); el.style.setProperty('--my', (e.clientY - r.top)+'px'); }
    });
  }, {passive:true});

  /* ── Hero scroll-linked scale/fade ── */
  function hero(){
    const brand = document.querySelector('.hp-brand');
    if (!brand || rm) return;
    brand.style.willChange = 'transform,opacity';
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = scrollY, h = innerHeight, p = Math.min(1, y / (h*.85));
      const s = 1 - p*.12, o = 1 - p*.9;
      if (brand.style.animationPlayState !== 'running'){
        brand.style.transform = 'scale('+s+')';
        brand.style.opacity = o;
      }
    };
    addEventListener('scroll', () => { if(!ticking){ ticking = true; requestAnimationFrame(update); } }, {passive:true});
    const done = () => { update(); };
    brand.addEventListener('animationend', done, {once:true});
  }

  /* ── Top navbar: hide on scroll down, show on scroll up ── */
  function nav(){
    const nav = document.querySelector('.apple-nav');
    if (!nav) return;
    let last = 0, ticking = false;
    addEventListener('scroll', () => {
      if (ticking) return; ticking = true;
      requestAnimationFrame(() => {
        const y = scrollY;
        nav.classList.toggle('is-hidden', y > last && y > 80);
        last = y; ticking = false;
      });
    }, {passive:true});
  }

  /* ── iOS switch a11y: same handler path (card onclick / keyboard→click) ── */
  function switchA11y(){
    const wrap = document.getElementById('services-list');
    if (!wrap) return;
    new MutationObserver(() => {
      wrap.querySelectorAll('.svc-card').forEach(card => {
        const sw = card.querySelector('.svc-cta');
        if (!sw || sw.dataset.aSw) return;
        sw.dataset.aSw = '1';
        sw.setAttribute('role','switch');
        const sync = () => sw.setAttribute('aria-checked', card.classList.contains('is-sel') ? 'true':'false');
        sync();
        sw.setAttribute('aria-label', (card.querySelector('.svc-title')?.textContent || 'Service').trim());
        sw.setAttribute('tabindex','0');
        sw.addEventListener('keydown', e => {
          if (e.key !== ' ' && e.key !== 'Enter') return;
          e.preventDefault(); sw.click();          // bubbles to card's existing onclick
        });
        new MutationObserver(sync).observe(card,{attributes:true,attributeFilter:['class']});
      });
    }).observe(wrap,{childList:true,subtree:true});
  }

  /* ── Booking step direction hook (visual only; goStep untouched) ── */
  function hookStep(){
    const page = document.getElementById('page-booking');
    if (!page || !window.goStep || page.dataset.aStepHook) return;
    page.dataset.aStepHook = '1';
    const orig = window.goStep;
    window.goStep = function(n){
      const cur = parseInt((document.querySelector('#page-booking .step-content.active')?.id || '').split('-')[1]) || 1;
      page.dataset.dir = n >= cur ? 'fwd' : 'back';
      page.dataset.step = n;
      try { dispatchEvent(new CustomEvent('apple:goStep',{detail:n})); } catch(e){}
      return orig.apply(this, arguments);
    };
  }

  /* ── Staggered entrance for re-rendered lists (indexes only) ── */
  function stagger(listSel){
    const list = document.querySelector(listSel);
    if (!list || list.classList.contains('a-stagger')) return;
    list.classList.add('a-stagger');
    new MutationObserver(() => {
      [...list.children].forEach((c,i) => c.style.setProperty('--i', Math.min(i,14)));
    }).observe(list,{childList:true});
    [...list.children].forEach((c,i) => c.style.setProperty('--i', Math.min(i,14)));
  }

  /* ── Success check draw (decorative SVG in existing .success-icon) ── */
  function successSvg(){
    const ic = document.querySelector('.success-icon');
    if (!ic || ic.dataset.aSvg) return;
    ic.dataset.aSvg = '1';
    ic.innerHTML = '<svg viewBox="0 0 36 26" fill="none" aria-hidden="true"><path class="a-check-path" d="M3 13.5 13.5 23 33 3" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  /* ── Currency (--text-secondary) wrapped out of price text ── */
  function money(){
    ['services-list','sum-price'].forEach(parentId => {
      const root = document.getElementById(parentId);
      if (!root) return;
      root.querySelectorAll('.svc-price,#sum-price').forEach(el => wrapPrice(el));
    });
  }
  function wrapPrice(el){
    if (el.dataset.aM) return;
    el.dataset.aM = '1';
    const wrap = () => {
      const parts = el.textContent.trim().split(/\s+/);
      const cur = el.querySelector('.a-cur');
      if (parts.length < 2){ if (cur) cur.remove(); return; }
      const want = parts[parts.length-1];
      if (cur && cur.textContent === want) return;
      const body = parts.slice(0,-1).join(' ');
      el.textContent = body+' ';
      const s = document.createElement('span'); s.className='a-cur'; s.textContent = want;
      el.appendChild(s);
    };
    wrap();
    new MutationObserver(wrap).observe(el,{childList:true,characterData:true,subtree:true});
  }

  /* ── Sliding highlight under active category ── */
  function aTabs(){
    const tabs = document.querySelector('#page-booking .svc-tabs');
    if (!tabs) return;
    let hl = tabs.querySelector('.a-tab-hl');
    if (!hl){ hl = document.createElement('i'); hl.className='a-tab-hl'; tabs.appendChild(hl); }
    const on = tabs.querySelector('.svc-tab.on');
    if (!on){ hl.style.opacity='0'; return; }
    hl.style.opacity='1';
    hl.style.width = on.offsetWidth+'px';
    hl.style.transform = `translateX(${on.offsetLeft - 4}px)`;
    // keep the active category visible WITHOUT hijacking the page scroll
    const tMax = tabs.scrollWidth - tabs.clientWidth;
    if (tMax > 0) {
      const tWant = on.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2;
      tabs.scrollTo({ left: Math.max(0, Math.min(tMax, tWant)), behavior: rm ? 'auto' : 'smooth' });
    }
  }

  /* ── Service rail: horizontal snap scroll — native touch + drag + wheel ──
     Presentation only; selection still routes through the card's own
     selectService contract. Replaces the former category-flip gesture. */
  function railEnhance(){
    document.querySelectorAll('#page-booking .svc-rail').forEach(rail => {
      if (rail.dataset.aRail) return;
      rail.dataset.aRail = '1';
      let down = false, moved = false, startX = 0, startY = 0, startScroll = 0;

      rail.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return; // touch uses native scroll-snap
        down = true; moved = false;
        startX = e.clientX; startY = e.clientY; startScroll = rail.scrollLeft;
      });
      rail.addEventListener('pointermove', e => {
        if (!down) return;
        const dx = e.clientX - startX, dy = e.clientY - startY;
        if (!moved && Math.abs(dx) < 6 && Math.abs(dy) > Math.abs(dx)) return; // vertical intent → page scroll
        if (!moved) { moved = true; rail.classList.add('rail-drag'); }
        rail.scrollLeft = startScroll - dx;
        e.preventDefault();
      });
      const finish = e => {
        if (!down) return;
        down = false;
        if (moved){
          rail.classList.remove('rail-drag');
          // momentum flick
          const v = e.clientX - startX;
          if (Math.abs(v) > 60){
            const [w, snap] = cardStep(rail);
            if (w) rail.scrollBy({ left: Math.round(v / w) * w * -1, behavior: 'smooth' });
          }
          // swallow the click that follows a real drag
          rail.__skip = Date.now();
          setTimeout(() => { rail.__skip = 0; }, 120);
        }
      };
      rail.addEventListener('pointerup', finish);
      rail.addEventListener('pointercancel', finish);
      rail.addEventListener('click', e => {
        if (rail.__skip && Date.now() - rail.__skip < 120){ e.stopPropagation(); e.preventDefault(); }
      }, true);
      rail.addEventListener('wheel', e => {
        if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;   // native horizontal
        const max = rail.scrollWidth - rail.clientWidth;
        if (max <= 2) return;                                    // rail fits — let page scroll
        const atStart = rail.scrollLeft <= 0;
        const atEnd = rail.scrollLeft >= max - 2;
        if ((e.deltaY < 0 && atStart) || (e.deltaY > 0 && atEnd)) return; // chain to page at edges
        e.preventDefault();
        e.stopPropagation();
        rail.scrollLeft += e.deltaY;
      }, { passive: false });

      function cardStep(r){
        const first = r.querySelector('.svc-card');
        if (!first) return [0, 0];
        const w = first.offsetWidth + parseFloat(getComputedStyle(r).columnGap || '0');
        return [w, first];
      }
      // Arrow keys move the rail when focus is inside it
      rail.addEventListener('keydown', e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        if (e.target.closest && e.target.closest('button')) return;
        const step = cardStep(rail)[0] || rail.clientWidth * .8;
        rail.scrollBy({ left: e.key === 'ArrowRight' ? step : -step, behavior: 'smooth' });
        e.preventDefault();
      });
    });
  }

  /* ── Per-service window: no-op sync hook (toggle re-renders via selectService) ── */

  const boot = () => { tag(); reveals(); hero(); nav(); switchA11y(); hookStep(); ['cal-grid','slots-grid','barbers-list'].forEach(id => stagger('#'+id)); successSvg(); if (!rm) smoothScroll(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* re-tag dynamically rendered lists after page switches (existing API, read-only) */
  const refresh = () => {
    tag(); reveals();
    ['cal-grid','slots-grid','barbers-list'].forEach(id => stagger('#'+id));

    successSvg(); aTabs(); money(); railEnhance();
  };
  window.addEventListener('pagechange', refresh);
  const _sp = window.showPage;
  if (typeof _sp === 'function' && !window.__appleShowPageWrapped){
    window.__appleShowPageWrapped = true;
    window.showPage = function(){ const r = _sp.apply(this, arguments); requestAnimationFrame(refresh); return r; };
  }
  window.addEventListener('apple:goStep', e => { if (e.detail === 5 || e.detail === 1) refresh(); });

  /* services re-render (new nodes) → re-apply presentation */
  const sl = document.getElementById('services-list');
  if (sl){
    new MutationObserver(() => { aTabs(); money(); railEnhance(); }).observe(sl,{childList:true});
  }
})();
