function renderServicesBanner() {
  const banner = document.getElementById('services-banner');
  if (!banner) return;
  if (state.selectedServices.length === 0) {
    banner.style.display = 'none';
    return;
  }
  const totalMins = getTotalDuration();
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  const durStr = h > 0 ? `${h}h${m > 0 ? m + 'min' : ''}` : `${m}min`;
  const names = state.selectedServices.map(s => s.name).join(' + ');
  const isLong = totalMins > 90; // Plus de 2 slots
  
  banner.style.display = 'block';
  banner.style.background = isLong ? 'rgba(127,29,29,.08)' : 'rgba(0,0,0,.05)';
  banner.style.border = '1px solid rgba(0,0,0,.08)';
  banner.style.borderRadius = '14px';
  banner.style.boxShadow = 'none';
  banner.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <div>
        <div style="font-size:.56rem;color:var(--ink-faint);text-transform:uppercase;letter-spacing:.18em">Sélection</div>
        <div style="font-size:.85rem;font-weight:600;color:#1d1d1f">${names}</div>
        ${isLong ? `<div style="font-size:.7rem;color:#8f3030;margin-top:.3rem">⚠️ Durée longue — confirmez avec le salon</div>` : ''}
      </div>
      <div style="text-align:right">
        <div style="font-size:.56rem;color:var(--ink-faint);letter-spacing:.14em;text-transform:uppercase">Durée totale</div>
        <div style="font-size:.95rem;font-weight:700;color:${isLong ? '#8f3030' : '#1d1d1f'}">⏱ ${durStr}</div>
      </div>
    </div>
  `;
}

function escHtml(x){
  return String(x == null ? '' : x)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

// Build + paint the premium service menu (category tabs + editorial grid)
// `animate` triggers the staggered entrance; incremental toggles pass false.
function renderServicesGrid(animate){
  const wrap = document.getElementById('services-list');
  if(!wrap) return;
  const src = Array.isArray(SERVICES) ? SERVICES : [];
  // Distinct real categories only (no "TOUS"). Barbe is always surfaced first.
  let cats = [...new Set(src.map(s => s.category))].filter(Boolean);
  if (cats.includes('Barbe')) cats = ['Barbe'].concat(cats.filter(c => c !== 'Barbe'));
  const active = cats.includes(activeServiceCat) ? activeServiceCat : (cats[0] || '');
  const shown = active ? src.filter(s => s.category === active) : [];

  const tabs = '<div class="svc-tabs" role="tablist" aria-label="Catégories de services">' + cats.map(c => {
    const cnt = src.filter(s => s.category === c).length;
    return `<button class="svc-tab${c === active ? ' on' : ''}" role="tab" aria-selected="${c === active}" onclick="setServiceCat('${escHtml(c)}')">${escHtml(c)}<span class="svc-tab-count">${cnt}</span></button>`;
  }).join('') + '</div>';

  const cards = shown.map((s, i) => {
    const isSelected = state.selectedServices.some(sel => sel.id === s.id);
    let media;
    if (s.img) {
      media = `<img class="svc-media-img" src="${s.img}" alt="${escHtml(s.name)}" loading="lazy">`;
    } else if (s.emoji && s.emoji.startsWith('http')) {
      media = `<div class="svc-ph"><img class="svc-ph-img" src="${s.emoji}" alt=""></div>`;
    } else {
      media = `<div class="svc-ph"><span>${s.emoji || '✂️'}</span></div>`;
    }
    const delay = animate ? ` style="animation-delay:${Math.min(i * 55, 480)}ms"` : '';
    const descShort = s.description
      ? `<p class="svc-desc">${escHtml(s.description)}</p>`
      : '';
    return `
    <div class="svc-card${isSelected ? ' is-sel' : ''}" onclick="selectService(${s.id})" role="group" aria-label="${escHtml(s.name)}"${delay}>
      <div class="svc-media">
        ${media}
        ${s.category ? `<span class="svc-chip">${escHtml(s.category)}</span>` : ''}
        <span class="svc-check" aria-hidden="true">✓</span>
        <button type="button" class="svc-info" aria-label="Détails de ${escHtml(s.name)}" onclick="event.stopPropagation();openServiceSheet(${s.id})"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16"/><circle cx="12" cy="8" r=".4" fill="currentColor" stroke="none"/></svg></button>
      </div>
      <div class="svc-body">
        <h3 class="svc-title">${escHtml(s.name)}</h3>
        ${descShort}
        <div class="svc-foot">
          <div class="svc-dur"><span class="svc-dur-lbl">Durée</span><b>${escHtml(s.duration)}</b></div>
          <div class="svc-price">${escHtml(s.price)}</div>
        </div>
        <div class="svc-cta" role="switch" aria-checked="${isSelected}" tabindex="0">${isSelected ? '✓ Ajouté' : 'Ajouter +'}</div>
      </div>
    </div>`;
  }).join('') || '<div class="empty-state"><div class="icon">✂️</div><p>Aucun service dans cette catégorie</p></div>';

  wrap.innerHTML = `<div class="svc-menu${animate ? ' svc-anim' : ''}">${tabs}<div class="svc-grid svc-rail">${cards}</div></div>`;
}

function renderServices(){
  renderServicesGrid(true);
  renderServicesBanner();
  renderBarbers();
}

function setServiceCat(c){
  activeServiceCat = c;
  renderServicesGrid(true);
}
window.setServiceCat = setServiceCat;

function toggleCategory(cat){ setServiceCat(cat); }
function toggleService(id){ /* legacy — no expansion in the new menu */ }
window.toggleCategory = toggleCategory;
window.toggleService = toggleService;

function selectService(id) {
  const svc = SERVICES.find(s => s.id === id);
  if (!svc) return;
  const idx = state.selectedServices.findIndex(s => s.id === id);
  if (idx >= 0) {
    state.selectedServices.splice(idx, 1); // deselect
  } else {
    state.selectedServices.push(svc); // add
  }
  // Keep backward compat
  state.selectedService = state.selectedServices[0] || null;
  renderServicesGrid(false);
  renderServicesBanner();
  checkStep1();
}

function renderBarbers() {
  const list = document.getElementById('barbers-list');
  // Check if currently viewing a Friday when re-rendering barbers
  const viewingFriday = state.selectedDate && new Date(state.selectedDate).getDay() === 5;

  list.innerHTML = BARBERS.map(b => {
    // Younes is unavailable on Fridays
    const isUnavailable = viewingFriday && b.name === 'Younes';
    const isSelected = state.selectedBarber?.id === b.id;

    return `
    <div class="barber-card ${isSelected ? 'selected':''} ${isUnavailable ? 'disabled':''}"
         onclick="${isUnavailable ? '' : `selectBarber(${b.id})`}"
         style="${isUnavailable ? 'opacity:0.4;cursor:not-allowed;' : ''}">
      ${b.photo
        ? `<div class="barber-avatar" style="padding:0;overflow:hidden"><img src="${b.photo}" style="width:100%;height:100%;object-fit:cover;border-radius:50%"></div>`
        : `<div class="barber-avatar">${b.emoji}</div>`}
      <div class="barber-name">${b.name}${isUnavailable ? ' <span style="font-size:.5rem;color:#ff6b6b">(Indisponible vendredi)</span>' : ''}</div>
      ${b.speciality ? `<div style="font-size:.6rem;color:rgba(0,0,0,0.4);text-align:center;margin-top:.2rem">${b.speciality}</div>` : ''}
    </div>
  `;
  }).join('');
}

function selectBarber(id) {
  state.selectedBarber = BARBERS.find(b => b.id === id);
  renderBarbers();
  checkStep1();
}

function checkStep1() {
  document.getElementById('btn-next-1').disabled = !(state.selectedServices.length > 0 && state.selectedBarber);
}

async function loadBlockedDates() {
  const { data } = await db.from('blocked_dates').select('blocked_date, barber');
  const selectedBarber = state.selectedBarber?.name;
  // Block date if: barber=null (all) OR barber matches selected
  state.blockedDates = (data || [])
    .filter(r => !r.barber || !selectedBarber || r.barber === selectedBarber)
    .map(r => r.blocked_date);
  renderCalendar();
}

