// ── TV MODE ──
let tvInterval = null;

function openTVMode() {
  document.getElementById('tv-mode').classList.add('active');
  renderTVMode();
  startTVRefresh();
}

function closeTVMode() {
  document.getElementById('tv-mode').classList.remove('active');
  if(tvInterval) clearInterval(tvInterval);
}

function startTVRefresh() {
  if(tvInterval) clearInterval(tvInterval);
  // Progress bar animation
  const bar = document.getElementById('tv-progress');
  bar.style.width = '0%';
  setTimeout(() => { bar.style.width = '100%'; }, 100);
  tvInterval = setInterval(() => {
    renderTVMode();
    bar.style.transition = 'none';
    bar.style.width = '0%';
    setTimeout(() => { bar.style.transition = 'width 30s linear'; bar.style.width = '100%'; }, 100);
  }, 30000);
}

async function renderTVMode() {
  const now = new Date();
  document.getElementById('tv-clock').textContent = now.toLocaleTimeString('fr-FR', {hour:'2-digit',minute:'2-digit'});
  document.getElementById('tv-date').textContent = now.toLocaleDateString('fr-FR', {weekday:'long', day:'numeric', month:'long'});

  const today = getToday();
  const { data } = await db.from('reservations').select('*')
    .eq('reservation_date', today)
    .order('reservation_time', {ascending: true});

  const all = data || [];
  const nowHHMM = now.toTimeString().slice(0,5);

  const grid = document.getElementById('tv-grid');
  grid.style.display = 'block';
  grid.style.overflowY = 'auto';

  // Load custom hours to include extra slots
  const { data: customHoursData } = await db.from('custom_hours').select('*').eq('date', today);
  const customHours = customHoursData || [];
  const extraHours = customHours.filter(h => h.type === 'extra');

  // Generate extra slots from custom_hours
  const extraSlots = [];
  extraHours.forEach(h => {
    let [sh, sm] = h.time_start.slice(0,5).split(':').map(Number);
    const [eh, em] = h.time_end.slice(0,5).split(':').map(Number);
    // Round start to nearest 30min
    if (sm < 15) sm = 0;
    else if (sm < 45) sm = 30;
    else { sh++; sm = 0; }
    while (sh * 60 + sm < eh * 60 + em) {
      const slot = `${String(sh % 24).padStart(2,'0')}:${String(sm).padStart(2,'0')}`;
      extraSlots.push(slot);
      sm += 30; if (sm >= 60) { sh++; sm -= 60; }
    }
  });

  // Combine ALL_SLOTS with extra slots and sort
  const allSlots = [...new Set([...ALL_SLOTS, ...(typeof YOUNES_EXTRA_SLOTS!=='undefined'?YOUNES_EXTRA_SLOTS:[]), ...extraSlots])].sort();

  const colHeaders = BARBERS.map(b => `
    <div style="flex:1;text-align:center;padding:.5rem .3rem;border-left:1px solid #93c5fd;background:#bfdbfe">
      ${b.photo 
        ? `<img src="${b.photo}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;display:block;margin:0 auto .3rem;border:2px solid #60a5fa">`
        : `<div style="font-size:1.4rem">${b.emoji}</div>`}
      <div style="font-family:'Playfair Display',serif;font-size:.95rem;font-weight:600;color:#0f172a">${b.name}</div>
    </div>
  `).join('');

  const rows = allSlots.map(slot => {
    const isPast = slot < nowHHMM;
    const isCurrent = slot === allSlots.find(s => s >= nowHHMM);

    const cells = BARBERS.map(b => {
      // Use slotOverlapsReservation to properly handle multi-service reservations
      const rdvs = all.filter(r => r.barber === b.name && r.status !== 'cancelled' && slotOverlapsReservation(slot, r));
      const rdv = rdvs.find(r => r.status === 'calling')
        || rdvs.find(r => r.status === 'confirmed')
        || rdvs.find(r => r.status === 'done')
        || rdvs.find(r => r.status === 'archived')
        || null;
      const isCalling = rdv?.status === 'calling';
      const isDone = rdv?.status === 'done';
      const isArchived = rdv?.status === 'archived';
      const isConfirmed = rdv?.status === 'confirmed';
      const showRdv = !!rdv;
      const isSlotStart = showRdv && parseTimeToMins(rdv.reservation_time) === parseTimeToMins(slot);
      const tvPrice = showRdv ? getTotalPriceTextFromReservationService(rdv.service) : '';

      let bg = '#dbeafe';
      if (isCalling) bg = '#111111';
      else if (isConfirmed) bg = '#2563eb';
      else if (isDone || isArchived) bg = '#e0f2fe';
      else if (isPast) bg = '#e0f2fe';

      const leftBorder = showRdv && (isConfirmed || isCalling) ? '3px solid #1e40af' : '1px solid var(--border)';

      return `
        <div style="flex:1;border-left:${leftBorder};padding:.3rem .5rem;min-height:44px;background:${bg}">
          ${showRdv ? (isSlotStart ? `
            <div style="font-size:.75rem;font-weight:700;color:${isCalling?'#ffffff':isConfirmed?'#ffffff':(isDone||isArchived)?'rgba(0,0,0,0.3)':'#111'};${(isDone||isArchived)?'text-decoration:line-through':''}">#${rdv.daily_ticket||rdv.id} ${rdv.client_name}</div>
            <div style="font-size:.6rem;color:${isCalling||isConfirmed?'rgba(255,255,255,0.75)':'rgba(0,0,0,0.35)'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${rdv.service}</div>
            <div style="font-size:.58rem;font-weight:600;color:${isCalling?'#fef08a':isConfirmed?'#e0f2fe':'#0f172a'};margin-top:.12rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">💰 ${tvPrice}</div>
            ${isDone ? `<div style="font-size:.55rem;color:#34d399;margin-top:.1rem">✓ Terminé</div>` : ''}
            ${isArchived ? `<div style="font-size:.55rem;color:#aaa;margin-top:.1rem">🗂 Vidé</div>` : ''}
          ` : `
            <div style="font-size:.7rem;font-weight:600;color:${isConfirmed?'#fff':'#0f172a'};opacity:.9">▸ #${rdv.daily_ticket||rdv.id} ${rdv.client_name}</div>
            <div style="font-size:.55rem;color:${isConfirmed?'rgba(255,255,255,0.7)':'rgba(0,0,0,0.4)'}">Occupé</div>
            ${tvPrice ? `<div style="font-size:.58rem;font-weight:600;color:${isCalling?'#fef08a':isConfirmed?'#e0f2fe':'#0f172a'};margin-top:.08rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">💰 ${tvPrice}</div>` : ''}
          `) : ''}
        </div>
      `;
    }).join('');

    return `
      <div style="display:flex;border-bottom:1px solid var(--border);background:${isCurrent?'rgba(0,0,0,0.05)':isPast?'rgba(0,0,0,0.015)':'transparent'}">
        <div style="width:52px;flex-shrink:0;padding:.3rem .4rem;display:flex;align-items:center;justify-content:center">
          <span style="font-size:.75rem;font-weight:${isCurrent?'700':'400'};color:${isPast?'rgba(0,0,0,0.25)':isCurrent?'#111':'rgba(0,0,0,0.5)'}">${slot}</span>
        </div>
        ${cells}
      </div>
    `;
  }).join('');

  // Stats summary for history
  const totalDone = all.filter(r => r.status === 'done').length;
  const totalCalling = all.filter(r => r.status === 'calling').length;
  const totalConfirmed = all.filter(r => r.status === 'confirmed').length;
  const totalCancelled = all.filter(r => r.status === 'cancelled').length;

  grid.innerHTML = `
    <!-- History bar -->
    <div style="background:#93c5fd;color:#0f172a;padding:.5rem 1rem;display:flex;gap:1.5rem;font-size:.7rem;align-items:center;border-bottom:1px solid #60a5fa">
      <span style="font-weight:600;letter-spacing:.1em">HISTORIQUE</span>
      <span>✓ Terminés: <strong>${totalDone}</strong></span>
      <span>⚡ En cours: <strong>${totalCalling}</strong></span>
      <span>📅 En attente: <strong>${totalConfirmed}</strong></span>
      ${totalCancelled > 0 ? `<span style="color:#ff8080">✗ Annulés: <strong>${totalCancelled}</strong></span>` : ''}
      <span style="margin-left:auto;opacity:.75">${all.length} RDV total aujourd'hui</span>
    </div>
    <div style="position:sticky;top:36px;z-index:2;background:#dbeafe;border-bottom:2px solid #60a5fa">
      <div style="display:flex">
        <div style="width:52px;flex-shrink:0"></div>
        ${colHeaders}
      </div>
    </div>
    ${rows}
  `;
}

document.getElementById('btn-tv-mode').addEventListener('click', openTVMode);

// Update TV clock every minute
setInterval(() => {
  if(document.getElementById('tv-mode').classList.contains('active')) {
    const now = new Date();
    document.getElementById('tv-clock').textContent = now.toLocaleTimeString('fr-FR', {hour:'2-digit',minute:'2-digit'});
  }
}, 60000);

