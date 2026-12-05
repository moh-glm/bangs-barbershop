// ── STATS MODE ──
async function openStatsMode() {
  document.getElementById('stats-mode').style.display = 'block';
  await loadStats();
}

function closeStatsMode() {
  document.getElementById('stats-mode').style.display = 'none';
}
window.closeStatsMode = closeStatsMode;

async function loadStats() {
  const { data } = await db.from('reservations').select('*').neq('status', 'cancelled');
  if (!data) return;

  const today = new Date();
  const todayStr = getToday();

  // KPIs
  const todayRdv = data.filter(r => r.reservation_date === todayStr).length;
  const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7);
  const weekRdv = data.filter(r => new Date(r.reservation_date) >= weekAgo).length;
  const totalRdv = data.length;

  // Calculate total revenue
  let totalRevenue = 0;
  data.forEach(r => {
    const serviceNames = r.service ? r.service.split(' + ') : [];
    serviceNames.forEach(name => {
      const svc = SERVICES.find(s => s.name === name.trim());
      if (svc?.price && svc.price !== 'À confirmer') {
        const num = parseInt(svc.price.replace(/\s/g,'').replace('DA','').replace(',',''));
        if (!isNaN(num) && num > 0) totalRevenue += num;
      }
    });
  });

  document.getElementById('stats-kpis').innerHTML = `
    <div style="background:#ffffff;border:1px solid var(--border);border-top:2px solid #000000;padding:.8rem;text-align:center">
      <div style="font-family:'Playfair Display',serif;font-size:1.8rem;color:#000000">${todayRdv}</div>
      <div style="font-size:.55rem;color:rgba(0,0,0,0.4);letter-spacing:.1em;text-transform:uppercase;margin-top:.2rem">Aujourd'hui</div>
    </div>
    <div style="background:#ffffff;border:1px solid var(--border);border-top:2px solid #a78bfa;padding:.8rem;text-align:center">
      <div style="font-family:'Playfair Display',serif;font-size:1.8rem;color:#a78bfa">${weekRdv}</div>
      <div style="font-size:.55rem;color:rgba(0,0,0,0.4);letter-spacing:.1em;text-transform:uppercase;margin-top:.2rem">7 jours</div>
    </div>
    <div style="background:#ffffff;border:1px solid var(--border);border-top:2px solid #222222;padding:.8rem;text-align:center">
      <div style="font-family:'Playfair Display',serif;font-size:1.8rem;color:#444444">${totalRdv}</div>
      <div style="font-size:.55rem;color:rgba(0,0,0,0.4);letter-spacing:.1em;text-transform:uppercase;margin-top:.2rem">Total RDV</div>
    </div>
    <div style="background:#111111;border:1px solid #111;border-top:2px solid #111;padding:.8rem;text-align:center">
      <div style="font-family:'Playfair Display',serif;font-size:1.6rem;color:#ffffff">${totalRevenue > 0 ? totalRevenue.toLocaleString() : '—'}</div>
      <div style="font-size:.55rem;color:rgba(255,255,255,0.5);letter-spacing:.1em;text-transform:uppercase;margin-top:.2rem">${totalRevenue > 0 ? 'DA revenus' : 'Prix non définis'}</div>
    </div>
  `;

  // Chart 7 days
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const str = (() => { const y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0'); return `${y}-${m}-${day}`; })();
    const count = data.filter(r => r.reservation_date === str).length;
    days.push({ str, count, label: d.toLocaleDateString('fr-FR', {weekday:'short'}) });
  }
  const maxCount = Math.max(...days.map(d => d.count), 1);
  document.getElementById('stats-chart').innerHTML = days.map(d => `
    <div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:.3rem">
      <div style="font-size:.65rem;color:rgba(0,0,0,0.5)">${d.count || ''}</div>
      <div style="width:100%;background:${d.str===todayStr?'#000000':'rgba(167,139,250,0.6)'};height:${Math.max(4, (d.count/maxCount)*80)}px;transition:height .5s"></div>
    </div>
  `).join('');
  document.getElementById('stats-chart-labels').innerHTML = days.map(d => `
    <div style="flex:1;text-align:center;font-size:.6rem;color:rgba(0,0,0,0.4)">${d.label}</div>
  `).join('');

  // Services
  const serviceCounts = {};
  data.forEach(r => { serviceCounts[r.service] = (serviceCounts[r.service] || 0) + 1; });
  const sortedServices = Object.entries(serviceCounts).sort((a,b) => b[1]-a[1]);
  const maxSvc = sortedServices[0]?.[1] || 1;
  document.getElementById('stats-services').innerHTML = sortedServices.map(([name, count]) => `
    <div>
      <div style="display:flex;justify-content:space-between;font-size:.8rem;margin-bottom:.3rem">
        <span>${name}</span><span style="color:#111111;font-weight:600">${count}</span>
      </div>
      <div style="background:rgba(0,0,0,0.05);height:6px;border-radius:3px">
        <div style="background:#ffffff;height:100%;border-radius:3px;width:${(count/maxSvc)*100}%;transition:width .5s"></div>
      </div>
    </div>
  `).join('');

  // Barbers
  const barberCounts = {};
  data.forEach(r => { if(r.barber) barberCounts[r.barber] = (barberCounts[r.barber] || 0) + 1; });
  const sortedBarbers = Object.entries(barberCounts).sort((a,b) => b[1]-a[1]);
  const maxBar = sortedBarbers[0]?.[1] || 1;
  document.getElementById('stats-barbers').innerHTML = sortedBarbers.map(([name, count], i) => `
    <div style="display:flex;align-items:center;gap:.8rem">
      <div style="font-size:.9rem">${['🥇','🥈','🥉','4️⃣'][i] || '•'}</div>
      <div style="flex:1">
        <div style="display:flex;justify-content:space-between;font-size:.8rem;margin-bottom:.3rem">
          <span>${name}</span><span style="color:#444444;font-weight:600">${count} rdv</span>
        </div>
        <div style="background:rgba(0,0,0,0.05);height:6px;border-radius:3px">
          <div style="background:#222222;height:100%;border-radius:3px;width:${(count/maxBar)*100}%;transition:width .5s"></div>
        </div>
      </div>
    </div>
  `).join('');

  // Monthly bilan — last 6 months with revenue estimation
  const monthlyData = {};
  data.forEach(r => {
    const month = r.reservation_date?.slice(0, 7);
    if (!month) return;
    if (!monthlyData[month]) monthlyData[month] = { count: 0, revenue: 0 };
    monthlyData[month].count++;
    // Extract price from services
    const serviceNames = r.service ? r.service.split(' + ') : [];
    serviceNames.forEach(name => {
      const svc = SERVICES.find(s => s.name === name.trim());
      if (svc?.price && svc.price !== 'À confirmer') {
        const num = parseInt(svc.price.replace(/\s/g,'').replace('DA','').replace(',',''));
        if (!isNaN(num) && num > 0) monthlyData[month].revenue += num;
      }
    });
  });
  const sortedMonths = Object.entries(monthlyData).sort((a,b) => a[0].localeCompare(b[0])).slice(-6);
  const maxMonth = Math.max(...sortedMonths.map(m => m[1].count), 1);
  const monthNames = ['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'];

  document.getElementById('stats-monthly').innerHTML = sortedMonths.length === 0
    ? '<div style="font-size:.75rem;color:rgba(0,0,0,0.3)">Pas encore de données</div>'
    : sortedMonths.map(([month, {count, revenue}]) => {
        const [y, m] = month.split('-');
        const label = `${monthNames[parseInt(m)-1]} ${y}`;
        return `
          <div style="padding:.6rem .8rem;background:#ffffff;border:1px solid var(--border);margin-bottom:.3rem">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.4rem">
              <span style="font-weight:600;font-size:.85rem">${label}</span>
              <div style="text-align:right">
                <span style="font-size:.82rem;font-weight:600">${count} rdv</span>
                ${revenue > 0 ? `<span style="font-size:.8rem;color:#111;font-weight:700;margin-left:.6rem">${revenue.toLocaleString()} DA</span>` : `<span style="font-size:.7rem;color:rgba(0,0,0,0.3);margin-left:.5rem">prix non définis</span>`}
              </div>
            </div>
            <div style="background:rgba(0,0,0,0.07);height:5px;border-radius:3px">
              <div style="background:#111111;height:100%;border-radius:3px;width:${(count/maxMonth)*100}%"></div>
            </div>
          </div>
        `;
      }).join('');
}

document.getElementById('btn-stats-mode').addEventListener('click', openStatsMode);

async function activateAlerts() {
  if (!('Notification' in window)) {
    showToast('Notifications non supportées sur ce navigateur', 'error');
    return;
  }
  const permission = await Notification.requestPermission();
  if (permission === 'granted') {
    document.getElementById('notif-btn-wrap').innerHTML = 
      '<div style="text-align:center;color:#444444;font-size:.8rem;padding:.5rem">✓ Alertes activées — vous serez notifié!</div>';
    showToast('Alertes activées! ✓', 'success');
  } else {
    showToast('Permission refusée — restez sur la page pour recevoir les alertes', 'error');
  }
}
window.activateAlerts = activateAlerts;

