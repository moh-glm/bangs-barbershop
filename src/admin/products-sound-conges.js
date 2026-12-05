// ── SOUND ──
function playNotificationSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const notes = [523, 659, 784, 1047]; // Do Mi Sol Do
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = freq;
      osc.type = 'sine';
      gain.gain.setValueAtTime(0.3, ctx.currentTime + i * 0.15);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.15 + 0.3);
      osc.start(ctx.currentTime + i * 0.15);
      osc.stop(ctx.currentTime + i * 0.15 + 0.3);
    });
  } catch(e) {}
}

// ── CONGÉS ──
async function loadConges() {
  const { data } = await db.from('blocked_dates').select('*').order('blocked_date');
  const list = document.getElementById('conges-list');
  if(!data || data.length === 0) {
    list.innerHTML = '<div style="font-size:.75rem;color:rgba(0,0,0,0.3);padding:.5rem">Aucun congé programmé</div>';
    return;
  }
  list.innerHTML = data.map(r => `
    <div style="display:flex;justify-content:space-between;align-items:center;background:rgba(255,80,80,0.05);border:1px solid rgba(255,80,80,0.2);padding:.7rem 1rem">
      <span style="font-size:.85rem">🗓 ${formatDate(r.blocked_date)} ${r.barber ? `<span style="color:#111111;font-size:.7rem">· ${r.barber}</span>` : '<span style="color:rgba(0,0,0,0.4);font-size:.7rem">· Tous</span>'}</span>
      <button onclick="deleteConge(${r.id})" style="background:none;border:none;color:#ff5555;cursor:pointer;font-size:.9rem">✕</button>
    </div>
  `).join('');
}

async function deleteConge(id) {
  const { error } = await db.from('blocked_dates').delete().eq('id', id);
  if(error) {
    showToast('Erreur: ' + error.message, 'error');
    return;
  }
  showToast('Congé supprimé ✓', 'success');
  await loadConges();
  await loadBlockedDates();
}

document.getElementById('btn-add-conge').addEventListener('click', async () => {
  const date = document.getElementById('conge-date').value;
  const barber = document.getElementById('conge-barber').value;
  if(!date) return;
  const { error } = await db.from('blocked_dates').insert({ blocked_date: date, barber: barber || null });
  if(error) {
    showToast('Déjà bloqué!', 'error');
  } else {
    showToast('Jour bloqué ✓', 'success');
    document.getElementById('conge-date').value = '';
    loadConges();
    loadBlockedDates();
  }
});

window.deleteConge = deleteConge;

