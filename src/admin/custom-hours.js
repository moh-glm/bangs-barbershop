// ── CUSTOM HOURS ──
async function loadCustomHours() {
  const { data } = await db.from('custom_hours').select('*').order('date').order('time_start');
  const list = document.getElementById('ch-list');
  if (!data || data.length === 0) { list.innerHTML = '<div style="font-size:.75rem;color:rgba(0,0,0,0.3);text-align:center;padding:.5rem">Aucun horaire custom</div>'; return; }
  list.innerHTML = data.map(r => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.7rem 1rem;background:rgba(128,207,255,0.05);border:1px solid rgba(128,207,255,0.15)">
      <span style="font-size:.8rem">${r.type === 'block' ? '🔴' : '🟢'} ${formatDate(r.date)} — ${r.time_start.slice(0,5)} → ${r.time_end.slice(0,5)} ${r.barber ? `<span style="color:#111111;font-size:.7rem">· ${r.barber}</span>` : '<span style="color:rgba(0,0,0,0.3);font-size:.7rem">· Tous</span>'}</span>
      <button onclick="deleteCustomHour(${r.id})" style="background:none;border:none;color:#ff8080;cursor:pointer;font-size:1rem">×</button>
    </div>
  `).join('');
}

async function deleteCustomHour(id) {
  const { error } = await db.from('custom_hours').delete().eq('id', id);
  if (error) { showToast('Erreur!', 'error'); return; }
  showToast('Supprimé ✓', 'success');
  loadCustomHours();
}
window.deleteCustomHour = deleteCustomHour;

document.getElementById('btn-add-ch').addEventListener('click', async () => {
  const date = document.getElementById('ch-date').value;
  const type = document.getElementById('ch-type').value;
  const startRaw = document.getElementById('ch-start').value;
  const endRaw = document.getElementById('ch-end').value;
  if (!date || !startRaw || !endRaw) { showToast('Remplissez tous les champs ⚠️', 'error'); return; }

  function toTime24(val) {
    if (!val) return null;
    if (/^\d{2}:\d{2}/.test(val)) return val.slice(0,5) + ':00';
    const [time, period] = val.split(' ');
    let [h, m] = time.split(':').map(Number);
    if (period === 'PM' && h !== 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:00`;
  }

  const start = toTime24(startRaw);
  const end = toTime24(endRaw);
  const chBarber = document.getElementById('ch-barber').value || null;

  if (start >= end) {
    const nextDay = new Date(date);
    nextDay.setDate(nextDay.getDate() + 1);
    const nextDayStr = (() => { const y=nextDay.getFullYear(),m=String(nextDay.getMonth()+1).padStart(2,'0'),d=String(nextDay.getDate()).padStart(2,'0'); return `${y}-${m}-${d}`; })();
    const [r1, r2] = await Promise.all([
      db.from('custom_hours').insert({ date, type, time_start: start, time_end: '23:59:00', barber: chBarber }),
      db.from('custom_hours').insert({ date: nextDayStr, type, time_start: '00:00:00', time_end: end, barber: chBarber })
    ]);
    if (r1.error || r2.error) { showToast('Erreur!', 'error'); return; }
    showToast('Horaire overnight appliqué ✓ (2 jours)', 'success');
  } else {
    const { error } = await db.from('custom_hours').insert({ date, type, time_start: start, time_end: end, barber: chBarber });
    if (error) { showToast('Erreur: ' + error.message, 'error'); return; }
    showToast('Horaire appliqué ✓', 'success');
  }

  document.getElementById('ch-date').value = '';
  document.getElementById('ch-start').value = '';
  document.getElementById('ch-end').value = '';
  loadCustomHours();
});

