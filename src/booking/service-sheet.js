let svcSheetServiceId = null;
let svcSheetReturnFocus = null;

function svcSheetSel(id) {
  return state.selectedServices.some(s => s.id === id);
}

function svcSheetRenderContent() {
  const s = SERVICES.find(x => x.id === svcSheetServiceId);
  if (!s) return;
  const mediaRoot = document.getElementById('ss-media');
  if (s.img) {
    mediaRoot.innerHTML = `<img class="ss-media-img" src="${s.img}" alt="${escHtml(s.name)}">`;
  } else if (s.emoji && s.emoji.startsWith('http')) {
    mediaRoot.innerHTML = `<div class="svc-ph"><img class="svc-ph-img" src="${s.emoji}" alt=""></div>`;
  } else {
    mediaRoot.innerHTML = `<div class="svc-ph"><span>${s.emoji || '✂️'}</span></div>`;
  }
  document.getElementById('ss-cat').textContent = s.category || '';
  document.getElementById('ss-title').textContent = s.name || '';
  document.getElementById('ss-desc').textContent = s.description || 'Consultez le salon pour tous les détails de ce service.';
  document.getElementById('ss-dur').textContent = s.duration || '—';
  document.getElementById('ss-price').textContent = s.price || 'À confirmer';
  svcSheetSyncToggle();
}

function svcSheetSyncToggle() {
  const sel = svcSheetSel(svcSheetServiceId);
  const btn = document.getElementById('ss-toggle');
  if (!btn) return;
  btn.textContent = sel ? '✓ Dans la réservation — retirer' : 'Ajouter ce service';
  btn.classList.toggle('svc-sheet-toggle-on', sel);
  const cont = document.getElementById('ss-continue');
  if (cont) {
    cont.style.display = state.selectedServices.length > 0 ? 'inline-block' : 'none';
    const hasBarber = !!state.selectedBarber;
    cont.textContent = hasBarber ? 'Choisir la date →' : 'Choisir le coiffeur →';
    cont.onclick = function() {
      closeServiceSheet();
      if (state.selectedBarber) { goStep(2); }
      else {
        goStep(1);
        const target = document.getElementById('barbers-list');
        if (target) target.scrollIntoView({behavior:'smooth', block:'center'});
      }
    };
  }
}

function openServiceSheet(id) {
  const s = SERVICES.find(x => x.id === id);
  if (!s) return;
  svcSheetServiceId = id;
  svcSheetReturnFocus = document.activeElement;
  svcSheetRenderContent();
  const root = document.getElementById('svc-sheet');
  root.classList.add('open');
  root.setAttribute('aria-hidden', 'false');
  document.body.classList.add('svc-sheet-lock');
  const closeBtn = root.querySelector('.svc-sheet-close');
  if (closeBtn) closeBtn.focus();
}

function closeServiceSheet() {
  const root = document.getElementById('svc-sheet');
  root.classList.remove('open');
  root.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('svc-sheet-lock');
  svcSheetServiceId = null;
  if (svcSheetReturnFocus && svcSheetReturnFocus.isConnected) {
    try { svcSheetReturnFocus.focus(); } catch (e) {}
  }
  svcSheetReturnFocus = null;
}

