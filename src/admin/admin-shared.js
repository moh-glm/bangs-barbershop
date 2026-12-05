function populateAdminSelects() {
  const barberOptions = BARBERS.map(b => `<option value="${b.name}">${b.name}</option>`).join('');
  const serviceOptions = SERVICES.map(s => `<option value="${s.name}">${s.name}</option>`).join('');
  
  ['conge-barber', 'ch-barber', 'hist-barber', 'credit-barber'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = `<option value="">Tous les coiffeurs</option>${barberOptions}`;
  });
  
  const wiBarber = document.getElementById('wi-barber');
  if (wiBarber) wiBarber.innerHTML = `<option value="">Choisir...</option>${barberOptions}`;
  
  const wiService = document.getElementById('wi-service');
  if (wiService) wiService.innerHTML = `<option value="">Choisir...</option>${serviceOptions}`;

  // Also update appeler suivant prompt options
  window._barberNames = BARBERS.map(b => b.name);
}

// ── CRÉDITS ──
async function loadCredits() {
  const { data } = await db.from('credits').select('*').order('created_at', { ascending: false });
  const list = document.getElementById('credits-list');
  if (!list) return;
  if (!data || data.length === 0) {
    list.innerHTML = '<div style="font-size:.75rem;color:rgba(0,0,0,0.3);text-align:center;padding:.5rem">Aucun crédit</div>';
    return;
  }

  // Group by barber — calculate totals
  const totals = {};
  data.forEach(c => {
    if (!totals[c.barber]) totals[c.barber] = 0;
    totals[c.barber] += c.amount;
  });

  // Summary per barber
  const summaryHTML = Object.entries(totals).map(([barber, total]) => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.5rem .8rem;background:${total > 0 ? 'rgba(52,211,153,0.08)' : 'rgba(0,0,0,0.03)'};border:1px solid ${total > 0 ? 'rgba(52,211,153,0.2)' : 'rgba(0,0,0,0.1)'}">
      <span style="font-size:.85rem;font-weight:600">💈 ${barber}</span>
      <span style="font-size:.9rem;font-weight:700;color:${total > 0 ? '#34d399' : '#111'}">${total > 0 ? '+' : ''}${total.toLocaleString()} DA</span>
    </div>
  `).join('');

  // Individual entries
  const entriesHTML = data.map(c => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.5rem .8rem;background:#ffffff;border:1px solid rgba(0,0,0,0.08)">
      <div>
        <div style="font-size:.78rem;font-weight:600">${c.barber} <span style="color:#34d399;font-weight:700">+${c.amount.toLocaleString()} DA</span></div>
        ${c.note ? `<div style="font-size:.65rem;color:rgba(0,0,0,0.4)">${c.note}</div>` : ''}
        <div style="font-size:.6rem;color:rgba(0,0,0,0.3)">${new Date(c.created_at).toLocaleDateString('fr-FR')}</div>
      </div>
      <button onclick="removeCredit(${c.id}, ${c.amount}, '${c.barber}')" style="background:none;border:none;color:#ff8080;cursor:pointer;font-size:.85rem">✕</button>
    </div>
  `).join('');

  list.innerHTML = `
    <div style="font-size:.6rem;color:rgba(0,0,0,0.4);text-transform:uppercase;letter-spacing:.1em;margin-bottom:.3rem">Total par coiffeur</div>
    ${summaryHTML}
    <div style="font-size:.6rem;color:rgba(0,0,0,0.4);text-transform:uppercase;letter-spacing:.1em;margin:.5rem 0 .3rem">Détail</div>
    ${entriesHTML}
  `;
}

async function removeCredit(id, amount, barber) {
  if (!confirm(`Rembourser ${amount.toLocaleString()} DA de ${barber}?`)) return;
  await db.from('credits').delete().eq('id', id);
  showToast(`✓ Crédit de ${barber} remboursé`, 'success');
  loadCredits();
}
window.removeCredit = removeCredit;

document.getElementById('btn-add-credit').addEventListener('click', async () => {
  const barber = document.getElementById('credit-barber').value;
  const amount = parseInt(document.getElementById('credit-amount').value);
  const note = document.getElementById('credit-note').value.trim();
  if (!barber) { showToast('Choisissez un coiffeur ⚠️', 'error'); return; }
  if (!amount || amount <= 0) { showToast('Entrez un montant ⚠️', 'error'); return; }
  const { error } = await db.from('credits').insert({ barber, amount, note: note || null });
  if (error) { showToast('Erreur!', 'error'); return; }
  showToast(`💰 Crédit de ${amount.toLocaleString()} DA ajouté pour ${barber}`, 'success');
  document.getElementById('credit-amount').value = '';
  document.getElementById('credit-note').value = '';
  loadCredits();
});

