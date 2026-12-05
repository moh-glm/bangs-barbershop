// ── HISTORIQUE ──
async function loadHistorique() {
  const from = document.getElementById('hist-date-from').value;
  const to = document.getElementById('hist-date-to').value;
  const barber = document.getElementById('hist-barber').value;
  const status = document.getElementById('hist-status').value;
  const search = document.getElementById('hist-search').value.trim().toLowerCase();
  const list = document.getElementById('hist-list');
  const summary = document.getElementById('hist-summary');

  list.innerHTML = '<div style="font-size:.75rem;color:rgba(0,0,0,0.3);text-align:center;padding:.5rem">Chargement...</div>';

  let query = db.from('reservations').select('*').order('reservation_date', {ascending: false}).order('reservation_time', {ascending: true});
  if (from) query = query.gte('reservation_date', from);
  if (to) query = query.lte('reservation_date', to);
  if (barber) query = query.eq('barber', barber);
  if (status) query = query.eq('status', status);
  query = query.limit(500);

  let { data } = await query;
  if (!data) data = [];

  // Client-side filter by name or phone
  if (search) {
    data = data.filter(r => 
      (r.client_name || '').toLowerCase().includes(search) ||
      (r.client_phone || '').includes(search)
    );
  }

  if (data.length === 0) {
    list.innerHTML = '<div style="font-size:.75rem;color:rgba(0,0,0,0.3);text-align:center;padding:1rem">Aucun résultat</div>';
    summary.textContent = '';
    return;
  }

  const done = data.filter(r => r.status === 'done').length;
  const cancelled = data.filter(r => r.status === 'cancelled').length;
  // Revenue
  let revenue = 0;
  data.forEach(r => {
    (r.service||'').split(' + ').forEach(name => {
      const svc = SERVICES.find(s => s.name === name.trim());
      if (svc?.price && svc.price !== 'À confirmer') {
        const n = parseInt(svc.price.replace(/\s/g,'').replace('DA',''));
        if (!isNaN(n)) revenue += n;
      }
    });
  });

  summary.innerHTML = `<span style="color:#111;font-weight:600">${data.length} résultats</span> · ✓ ${done} terminés · ✗ ${cancelled} annulés${revenue > 0 ? ` · <strong>${revenue.toLocaleString()} DA</strong>` : ''}`;

  const nowStr = getToday();
  const nowTime = new Date().toTimeString().slice(0,5);
  const statusColors = { confirmed:'#3b82f6', done:'#34d399', cancelled:'#ff8080', calling:'#f59e0b', past:'#aaa' };
  const statusLabels = { confirmed:'Confirmé', calling:'En cours', done:'✓ Terminé', cancelled:'✗ Annulé', past:'Passé' };

  function getDS(r) {
    if (r.status === 'done') return 'done';
    if (r.status === 'cancelled') return 'cancelled';
    if (r.status === 'calling') return 'calling';
    if (r.reservation_date < nowStr) return 'past';
    if (r.reservation_date === nowStr && r.reservation_time?.slice(0,5) < nowTime) return 'past';
    return 'confirmed';
  }

  // Group by date
  const byDate = {};
  data.forEach(r => {
    if (!byDate[r.reservation_date]) byDate[r.reservation_date] = {};
    if (!byDate[r.reservation_date][r.barber]) byDate[r.reservation_date][r.barber] = [];
    byDate[r.reservation_date][r.barber].push(r);
  });
  const sortedDates = Object.keys(byDate).sort((a,b) => b.localeCompare(a));
  const colW = `${Math.floor(100 / (BARBERS.length + 1))}%`;

  const barberHeaders = BARBERS.map(b => `
    <th style="padding:.5rem .4rem;text-align:center;border-left:1px solid #ddd;font-size:.7rem;font-weight:600;background:#111;color:#fff;width:${colW};min-width:80px">
      ${b.photo ? `<img src="${b.photo}" style="width:24px;height:24px;border-radius:50%;object-fit:cover;display:block;margin:0 auto .2rem">` : b.emoji}
      ${b.name}
    </th>
  `).join('');

  const tableRows = sortedDates.map(date => {
    const [y,m,d] = date.split('-');
    const dayName = new Date(date).toLocaleDateString('fr-FR', {weekday:'short'});
    const dayAll = Object.values(byDate[date]).flat();
    const dayDone = dayAll.filter(r => r.status === 'done').length;
    const dayCancelled = dayAll.filter(r => r.status === 'cancelled').length;

    const cells = BARBERS.map(b => {
      const rdvs = (byDate[date][b.name] || []).sort((a,c) => a.reservation_time > c.reservation_time ? 1 : -1);
      if (!rdvs.length) return `<td style="border-left:1px solid #eee;padding:.3rem;background:rgba(0,0,0,0.01)"></td>`;
      return `<td style="border-left:1px solid #eee;padding:.3rem;vertical-align:top">
        ${rdvs.map(r => `
          <div style="margin-bottom:.3rem;padding:.25rem .4rem;border-left:2px solid ${statusColors[getDS(r)]||'#ccc'};background:rgba(0,0,0,0.02);display:flex;align-items:flex-start;gap:.4rem">
            ${r.status !== 'cancelled' ? `<input type="checkbox" data-id="${r.id}" style="margin-top:.15rem;flex-shrink:0;cursor:pointer">` : '<span style="width:13px;display:inline-block"></span>'}
            <div style="min-width:0">
              <div style="font-size:.68rem;font-weight:700;color:#111">${r.reservation_time?.slice(0,5)} ${r.client_name}</div>
              <div style="font-size:.6rem;color:rgba(0,0,0,0.45)">${r.service||'—'}</div>
              <div style="font-size:.6rem;color:rgba(0,0,0,0.35)">📞 ${r.client_phone||'—'}</div>
              <div style="font-size:.58rem;color:${statusColors[getDS(r)]||'#888'}">${statusLabels[getDS(r)]||''}</div>
            </div>
          </div>
        `).join('')}
      </td>`;
    }).join('');

    return `<tr>
      <td style="padding:.4rem .5rem;background:#f5f5f5;border-bottom:1px solid #ddd;white-space:nowrap;vertical-align:top;position:sticky;left:0;z-index:1">
        <div style="font-size:.78rem;font-weight:700;color:#111">${d}/${m}</div>
        <div style="font-size:.6rem;color:rgba(0,0,0,0.4)">${dayName}</div>
        <div style="font-size:.58rem;color:#34d399">✓${dayDone}</div>
        ${dayCancelled > 0 ? `<div style="font-size:.58rem;color:#ff8080">✗${dayCancelled}</div>` : ''}
      </td>
      ${cells}
    </tr>`;
  }).join('');

  list.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.5rem">
      <span style="font-size:.7rem;color:rgba(0,0,0,0.4)">Cochez pour sélectionner</span>
      <button onclick="cancelSelectedHist()" style="background:rgba(255,80,80,0.1);border:1px solid rgba(255,80,80,0.3);color:#ff8080;padding:.4rem .8rem;cursor:pointer;font-size:.75rem;font-family:'DM Sans',sans-serif">✗ Annuler sélection</button>
    </div>
    <div style="overflow-x:auto;border:1px solid #ddd;max-height:60vh;overflow-y:auto">
      <table style="width:100%;border-collapse:collapse;min-width:300px">
        <thead style="position:sticky;top:0;z-index:2">
          <tr>
            <th style="padding:.5rem .4rem;text-align:left;background:#111;color:#fff;font-size:.7rem;width:50px;position:sticky;left:0;z-index:3">Date</th>
            ${barberHeaders}
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>
  `;
}
async function cancelSelectedHist() {
  const checkboxes = document.querySelectorAll('#hist-list input[type="checkbox"]:checked');
  if (checkboxes.length === 0) { showToast('Aucune sélection ⚠️', 'error'); return; }
  if (!confirm(`Annuler ${checkboxes.length} réservation(s)?`)) return;
  const ids = [...checkboxes].map(cb => cb.dataset.id);
  await Promise.all(ids.map(id => db.from('reservations').update({status:'cancelled'}).eq('id', id)));
  showToast(`✗ ${ids.length} annulée(s)`, 'success');
  loadHistorique();
}
window.cancelSelectedHist = cancelSelectedHist;

window.loadHistorique = loadHistorique;

document.getElementById('btn-hist-search').addEventListener('click', loadHistorique);

