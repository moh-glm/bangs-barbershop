// ── CONFIRM ──
async function confirmBooking() {
  const btn = document.getElementById('btn-confirm');
  btn.disabled = true;
  btn.textContent = 'Enregistrement...';

  // Check double booking — all slots that would be occupied by this reservation
  const totalDur = getTotalDuration() || 45;
  const slotsNeeded = Math.ceil(totalDur / 45);
  const selectedMins = parseInt(state.selectedTime.slice(0,2)) * 60 + parseInt(state.selectedTime.slice(3,5));
  const endMins = selectedMins + totalDur;

  // Enforce last-slot rule: all barbers except Younes end at 21:00 (21:45 removed). Younes unchanged.
  const barberName = state.selectedBarber?.name || '';
  if (!isSlotAllowedForBarber(state.selectedTime, barberName)) {
    showToast('Ce créneau n\'est pas disponible pour ce coiffeur ⚠️', 'error');
    btn.disabled = false;
    btn.textContent = '✓ Confirmer le rendez-vous';
    goStep(2);
    return;
  }

  // Check closing time (21h)
  if (endMins > 22 * 60 + 30) {
    showToast('Ce créneau dépasse l\'heure de fermeture (22:30) ⚠️', 'error');
    btn.disabled = false;
    btn.textContent = '✓ Confirmer le rendez-vous';
    goStep(2);
    return;
  }
  
  // Build list of slots this reservation would occupy
  const occupiedSlots = [];
  for (let i = 0; i < slotsNeeded; i++) {
    const mins = selectedMins + i * 45;
    const h = String(Math.floor(mins / 60) % 24).padStart(2,'0');
    const m = String(mins % 60).padStart(2,'0');
    occupiedSlots.push(`${h}:${m}`);
  }

  // Check if any of these slots are taken
  const { data: existingSlots } = await db.from('reservations')
    .select('reservation_time, service')
    .eq('reservation_date', state.selectedDate)
    .eq('barber', state.selectedBarber?.name)
    .in('status', ['confirmed', 'calling']);

  let conflict = false;
  (existingSlots || []).forEach(r => {
    const serviceNames = r.service ? r.service.split(' + ') : [];
    let dur = 0;
    serviceNames.forEach(name => {
      const svc = SERVICES.find(s => s.name === name.trim());
      dur += svc?.durationMins || 45;
    });
    if (dur === 0) dur = 45;
    const existingSlotsMins = parseInt(r.reservation_time.slice(0,2)) * 60 + parseInt(r.reservation_time.slice(3,5));
    const existingSlotsCount = Math.ceil(dur / 45);
    for (let i = 0; i < existingSlotsCount; i++) {
      const mins = existingSlotsMins + i * 45;
      const sh = String(Math.floor(mins / 60) % 24).padStart(2,'0');
      const sm = String(mins % 60).padStart(2,'0');
      if (occupiedSlots.includes(`${sh}:${sm}`)) { conflict = true; break; }
    }
  });

  if (conflict) {
    showToast('Ce créneau est déjà pris! Choisissez un autre ⚠️', 'error');
    btn.disabled = false;
    btn.textContent = '✓ Confirmer le rendez-vous';
    goStep(2);
    return;
  }

  // Check blacklist
  const clientPhone = document.getElementById('inp-phone').value.trim();
  const { data: blacklisted } = await db.from('blacklist').select('id').eq('phone', clientPhone).limit(1);
  if (blacklisted && blacklisted.length > 0) {
    showToast('Réservation impossible ⚠️', 'error');
    btn.disabled = false;
    btn.textContent = '✓ Confirmer le rendez-vous';
    return;
  }

  // Check client already booked same date + barber (active only)
  const { data: alreadyBooked } = await db.from('reservations')
    .select('id')
    .eq('reservation_date', state.selectedDate)
    .eq('barber', state.selectedBarber?.name)
    .eq('client_phone', clientPhone)
    .in('status', ['confirmed', 'calling']);

  if(alreadyBooked && alreadyBooked.length > 0) {
    showToast('Vous avez déjà une réservation avec ce coiffeur aujourd\'hui! ⚠️', 'error');
    btn.disabled = false;
    btn.textContent = '✓ Confirmer le rendez-vous';
    return;
  }

  // Get daily ticket number PER BARBER
  const { count } = await db.from('reservations')
    .select('*', { count: 'exact', head: true })
    .eq('reservation_date', state.selectedDate)
    .eq('barber', state.selectedBarber?.name)
    .in('status', ['confirmed', 'calling']);
  const dailyTicket = (count || 0) + 1;

  const { data: insertData, error: insertError } = await db.from('reservations').insert({
    client_name: document.getElementById('inp-name').value.trim(),
    client_phone: document.getElementById('inp-phone').value.trim(),
    service: state.selectedServices.map(s => s.name).join(' + '),
    barber: state.selectedBarber?.name,
    reservation_date: state.selectedDate,
    reservation_time: state.selectedTime,
    status: 'confirmed',
    daily_ticket: dailyTicket
  }).select('id, daily_ticket').single();

  if(insertError) {
    if(insertError.code === '23505') {
      showToast('Ce créneau vient d\'être pris! Choisissez un autre ⚠️', 'error');
      goStep(2);
    } else {
      showToast('Erreur: ' + insertError.message, 'error');
    }
    btn.disabled = false;
    btn.textContent = '✓ Confirmer le rendez-vous';
  } else {
    // Show success details
    const tickNo = insertData?.daily_ticket || insertData?.id || '—';
    const evTitle = 'BANGS — ' + state.selectedBarber?.name;
    const evDate = state.selectedDate;
    const evTime = state.selectedTime;
    const evDur = (getTotalDuration() || 45);
    const evDt = new Date(evDate + 'T' + evTime + ':00');
    const evEnd = new Date(evDt.getTime() + evDur * 60000);
    const pad2 = n => String(n).padStart(2, '0');
    const icsDate = d => d.getFullYear() + pad2(d.getMonth()+1) + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + pad2(d.getMinutes()) + '00';
    const ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//BANGS//FR\r\nBEGIN:VEVENT\r\nUID:' + Date.now() + '@bangs\r\nDTSTAMP:' + icsDate(new Date()) + '\r\nDTSTART:' + icsDate(evDt) + '\r\nDTEND:' + icsDate(evEnd) + '\r\nSUMMARY:' + evTitle + '\r\nDESCRIPTION:' + state.selectedServices.map(s=>s.name).join(' + ') + '\r\nEND:VEVENT\r\nEND:VCALENDAR';
    document.getElementById('success-details').innerHTML = `
      <div class="lux-success-card">
        <div class="lux-success-head">
          <div class="lux-success-tick">#${tickNo}</div>
          <div class="lux-success-tick-lbl">Votre ticket</div>
          <p class="lux-success-note">Montrez ce numéro au barbier</p>
        </div>
        <div class="lux-success-divider"></div>
        <div class="lux-success-rows">
          <div class="lux-success-row"><span>Coiffeur</span><b>${state.selectedBarber?.name}</b></div>
          <div class="lux-success-row"><span>Service</span><b>${state.selectedServices.map(s=>s.name).join(' + ')}</b></div>
          <div class="lux-success-row"><span>Date</span><b>${formatDate(state.selectedDate)}</b></div>
          <div class="lux-success-row"><span>Heure</span><b>${state.selectedTime}</b></div>
        </div>
        <a class="lux-cal-btn" href="data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}" download="bangs-rdv.ics">＋ Ajouter au calendrier</a>
        <div id="notif-btn-wrap" style="margin-bottom:.6rem">
          <button onclick="activateAlerts()" class="lux-alert-btn">🔔 Activer les alertes — prévenez-moi quand c'est mon tour</button>
        </div>
      </div>
    `;
    // Save phone locally for Mes RDV
    localStorage.setItem('bangs_phone', document.getElementById('inp-phone').value.trim());
    // Save my ticket info
    localStorage.setItem('my_ticket', JSON.stringify({
      ticket: insertData?.daily_ticket || insertData?.id,
      barber: state.selectedBarber?.name,
      time: state.selectedTime,
      date: state.selectedDate,
      id: insertData?.id
    }));
    playNotificationSound();
    showToast('Réservation confirmée! ✓', 'success');
    setupRealtimeListener(insertData?.id);
    goStep(5);
  }
}

function resetBooking() {
  state.selectedService = null;
  state.selectedServices = [];
  state.selectedBarber = null;
  state.selectedDate = null;
  state.selectedTime = null;
  document.getElementById('inp-name').value = '';
  document.getElementById('inp-phone').value = '';
  goStep(1);
  renderServices();
}

