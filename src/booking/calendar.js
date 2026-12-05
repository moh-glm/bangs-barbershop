// ── CALENDAR ──
const MONTHS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const DAYS = ['D','L','M','M','J','V','S'];

function renderCalendar() {
  const y = state.calYear, m = state.calMonth;
  document.getElementById('cal-month').textContent = MONTHS[m] + ' ' + y;
  const grid = document.getElementById('cal-grid');
  grid.innerHTML = DAYS.map(d => `<div class="cal-day-name">${d}</div>`).join('');
  const first = new Date(y, m, 1).getDay();
  const days = new Date(y, m+1, 0).getDate();
  const today = new Date(); today.setHours(0,0,0,0);
  for(let i=0;i<first;i++) grid.innerHTML += `<div class="cal-day empty"></div>`;
  for(let d=1;d<=days;d++) {
    const date = new Date(y,m,d);
    const isPast = date < today;
    const dateStr = `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const isSelected = state.selectedDate === dateStr;
    const isBlocked = state.blockedDates.includes(dateStr);

    // Block Fridays for Younes
    const isFriday = date.getDay() === 5;
    const younesBlockedFriday = isFriday && state.selectedBarber?.name === 'Younes';

    const isDisabled = isPast || isBlocked || younesBlockedFriday;
    const blockLabel = younesBlockedFriday ? 'Younes indispo.' : (isBlocked ? 'Fermé' : '');

    grid.innerHTML += `<div class="cal-day ${isDisabled?'disabled':''} ${(isBlocked || younesBlockedFriday)?'blocked':''} ${isSelected?'selected':''} ${date.getTime()===today.getTime()?'today':''}"
      onclick="${isDisabled?'':'selectDate(\''+dateStr+'\')'}">${d}${blockLabel?`<span style="display:block;font-size:.4rem;color:#ff8080">${blockLabel}</span>`:''}</div>`;
  }
}

function prevMonth() {
  if(state.calMonth === 0) { state.calMonth=11; state.calYear--; }
  else state.calMonth--;
  renderCalendar();
}

function nextMonth() {
  if(state.calMonth === 11) { state.calMonth=0; state.calYear++; }
  else state.calMonth++;
  renderCalendar();
}

async function selectDate(dateStr) {
  state.selectedDate = dateStr;
  state.selectedTime = null;
  document.getElementById('btn-next-2').disabled = true;

  // Check if Younes is selected and date is Friday
  const selectedDay = new Date(dateStr).getDay();
  if (state.selectedBarber?.name === 'Younes' && selectedDay === 5) {
    alert('⚠️ Younes n\'est pas disponible le vendredi.\n\nVeuillez choisir un autre jour ou un autre coiffeur.');
    return; // Don't proceed with this date selection
  }

  renderCalendar();
  const slotsWrap = document.getElementById('slots-wrap');
  slotsWrap.style.display = 'block';
  document.getElementById('slots-grid').innerHTML = '<div class="loader"><div class="spinner"></div></div>';
  // Load booked slots + custom hours together
  const [slotsRes, chRes] = await Promise.all([
    db.from('reservations').select('reservation_time, service')
      .eq('reservation_date', dateStr)
      .eq('barber', state.selectedBarber?.name || '')
      .neq('status', 'cancelled')
      .neq('status', 'done')
      .in('status', ['confirmed', 'calling']),
    db.from('custom_hours').select('*').eq('date', dateStr).or(`barber.is.null,barber.eq.${state.selectedBarber?.name || ''}`)
  ]);

  // Build all blocked slots considering duration
  const bookedSet = new Set();
  (slotsRes.data || []).forEach(r => {
    // Handle multi-service (e.g. "Coupe + Barbe + Protéine")
    const serviceNames = r.service ? r.service.split(' + ') : [];
    let totalDur = 0;
    serviceNames.forEach(name => {
      const svc = SERVICES.find(s => s.name === name.trim());
      totalDur += svc?.durationMins || 45;
    });
    if (totalDur === 0) totalDur = 45;
    const slots = Math.ceil(totalDur / 45);
    const [h, m] = r.reservation_time.split(':').map(Number);
    const startMins = h * 60 + m;
    for (let i = 0; i < slots; i++) {
      const mins = startMins + i * 45;
      const sh = String(Math.floor(mins / 60) % 24).padStart(2,'0');
      const sm = String(mins % 60).padStart(2,'0');
      bookedSet.add(`${sh}:${sm}`);
    }
  });
  state.bookedSlots = [...bookedSet];
  state.customHours = chRes.data || [];
  renderSlots();
}

async function loadAndRenderSlots() {
  // Load custom hours for selected date
  const { data: chData } = await db.from('custom_hours').select('*').eq('date', state.selectedDate);
  state.customHours = chData || [];
  renderSlots();
}

function renderSlots() {
  const grid = document.getElementById('slots-grid');
  const d = new Date(state.selectedDate);
  const isFri = d.getDay() === 5;
  const now = new Date();
  const isToday = state.selectedDate === getToday();
  const currentHHMM = now.toTimeString().slice(0,5);

  const blocked = (state.customHours || []).filter(h => h.type === 'block');
  const extra = (state.customHours || []).filter(h => h.type === 'extra');

  // Generate extra slots
  const extraSlots = [];
  extra.forEach(h => {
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

  const barberName = state.selectedBarber?.name;
  const baseSlots = (barberName === 'Younes') ? [...ALL_SLOTS, ...YOUNES_EXTRA_SLOTS] : ALL_SLOTS;
  const allSlots = filterSlotsForBarber(
    [...new Set([...baseSlots, ...extraSlots])].sort(),
    barberName
  ).filter(s => isSlotAllowedForBarber(s, barberName));

  const validSlots = allSlots.filter(s => {
    const h = parseInt(s.split(':')[0]);
    const isNight = h >= 23 || h < 4; // after 22:00
    if (isFri && h < 15 && !extraSlots.includes(s)) return false;
    if (!isFri && h < 10 && !extraSlots.includes(s)) return false;
    if (isNight && !extraSlots.includes(s)) return false;
    if (isToday && s <= currentHHMM) return false;
    const isBlocked = blocked.some(b => {
      const slotMins = parseInt(s.slice(0,2)) * 60 + parseInt(s.slice(3,5));
      const startMins = parseInt(b.time_start.slice(0,2)) * 60 + parseInt(b.time_start.slice(3,5));
      const endMins = parseInt(b.time_end.slice(0,2)) * 60 + parseInt(b.time_end.slice(3,5));
      return slotMins >= startMins && slotMins < endMins;
    });
    if (isBlocked) return false;
    return true;
  });
  const serviceDuration = getTotalDuration() || 45;
  const slotsNeeded = Math.ceil(serviceDuration / 45);
  const h = Math.floor(serviceDuration / 60);
  const m = serviceDuration % 60;
  const durStr = h > 0 ? `${h}h${m > 0 ? m+'min' : ''}` : `${m}min`;

  // Show duration info
  const slotsTitle = document.querySelector('.slots-title');
  if (slotsTitle) slotsTitle.innerHTML = `CRÉNEAUX DISPONIBLES <span style="color:rgba(0,0,0,0.4);font-weight:400;font-size:.6rem">(durée totale: ${durStr})</span>`;

  const closingMins = 22 * 60 + 30; // 22:30 fermeture réelle
  // Extra hours might extend closing — find max closing from extras
  const maxClosing = extra.length > 0 
    ? Math.max(closingMins, ...extra.map(e => parseInt(e.time_end.slice(0,2)) * 60 + parseInt(e.time_end.slice(3,5))))
    : closingMins;

  // Filter: slot must exist + service must END at or before closing (22:00)
  const availableSlots = validSlots.filter(s => {
    const slotMins = parseInt(s.slice(0,2)) * 60 + parseInt(s.slice(3,5));
    return slotMins + serviceDuration <= maxClosing;
  });

  grid.innerHTML = availableSlots.map(s => {
    const slotMins = parseInt(s.slice(0,2)) * 60 + parseInt(s.slice(3,5));

    // Check: all occupied slots must be free
    let isBooked = false;
    for (let i = 0; i < slotsNeeded; i++) {
      const checkMins = slotMins + i * 45;
      const checkH = String(Math.floor(checkMins / 60) % 24).padStart(2,'0');
      const checkM = String(checkMins % 60).padStart(2,'0');
      if (state.bookedSlots.includes(`${checkH}:${checkM}`)) { isBooked = true; break; }
    }

    const isSelected = state.selectedTime === s;
    return `<div class="slot ${isBooked?'booked':''} ${isSelected?'selected':''}" onclick="${isBooked?'':'selectSlot(\''+s+'\')'}">${s}</div>`;
  }).join('');
}

function selectSlot(time) {
  state.selectedTime = time;
  renderSlots();
  document.getElementById('btn-next-2').disabled = false;
}

