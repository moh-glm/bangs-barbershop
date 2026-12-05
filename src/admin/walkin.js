function getWalkinSlotsForBarber(barberName) {
  const now = new Date();
  const isFri = now.getDay() === 5;
  const base = (barberName === 'Younes') ? [...ALL_SLOTS, ...YOUNES_EXTRA_SLOTS] : ALL_SLOTS;
  return [...new Set(base)].sort().filter(s => {
    const h = parseInt(s);
    if (isFri && h < 15) return false;
    if (!isFri && h < 10) return false;
    return isSlotAllowedForBarber(s, barberName);
  });
}

function refreshWalkinTimes() {
  const barber = document.getElementById('wi-barber').value;
  const timeSelect = document.getElementById('wi-time');
  const slots = getWalkinSlotsForBarber(barber);
  const prev = timeSelect.value;
  timeSelect.innerHTML = slots.map(s => `<option>${s}</option>`).join('');
  const hhmm = new Date().toTimeString().slice(0,5);
  const closest = slots.find(s => s >= hhmm) || slots[slots.length-1] || '';
  timeSelect.value = slots.includes(prev) ? prev : closest;
}

function openWalkin() {
  // Fill time select with today's slots (barber-dependent; Younes keeps 21:45)
  refreshWalkinTimes();
  document.getElementById('wi-barber').onchange = refreshWalkinTimes;
  document.getElementById('walkin-modal').style.display = 'block';
}

function closeWalkin() {
  document.getElementById('walkin-modal').style.display = 'none';
  document.getElementById('wi-name').value = '';
  document.getElementById('wi-phone').value = '';
  document.getElementById('wi-barber').value = '';
  document.getElementById('wi-service').value = '';
}

document.getElementById('btn-walkin').addEventListener('click', openWalkin);
document.getElementById('btn-walkin-confirm').addEventListener('click', async () => {
  const name = document.getElementById('wi-name').value.trim();
  const phone = document.getElementById('wi-phone').value.trim() || 'Walk-in';
  const barber = document.getElementById('wi-barber').value;
  const service = document.getElementById('wi-service').value;
  const time = document.getElementById('wi-time').value;
  const today = getToday();

  if(!name || !barber || !service) {
    showToast('Remplissez tous les champs ⚠️', 'error');
    return;
  }

  // Check if Younes is being booked on Friday
  const todayDate = new Date(today);
  if (barber === 'Younes' && todayDate.getDay() === 5) {
    showToast('⚠️ Younes n\'est pas disponible le vendredi', 'error');
    return;
  }
  if (!isSlotAllowedForBarber(time, barber)) {
    showToast('Ce créneau n\'est pas disponible pour ce coiffeur ⚠️', 'error');
    return;
  }

  const btn = document.getElementById('btn-walkin-confirm');
  btn.disabled = true;
  btn.textContent = '...';

  const { count: wiCount } = await db.from('reservations')
    .select('*', { count: 'exact', head: true })
    .eq('reservation_date', today);
  const wiTicket = (wiCount || 0) + 1;

  const { error } = await db.from('reservations').insert({
    client_name: name,
    client_phone: phone,
    service: service,
    barber: barber,
    reservation_date: today,
    reservation_time: time,
    status: 'confirmed',
    daily_ticket: wiTicket
  });

  if(error) {
    showToast(error.code === '23505' ? 'Créneau déjà pris! ⚠️' : 'Erreur!', 'error');
  } else {
    showToast('Walk-in enregistré! ✓', 'success');
    closeWalkin();
      }
  btn.disabled = false;
  btn.textContent = '✓ Enregistrer';
});

window.closeWalkin = closeWalkin;

