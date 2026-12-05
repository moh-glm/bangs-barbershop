// ── ADMIN ──
let ADMIN_PASS = 'Bangs2024!'; // Default fallback

async function loadAdminPass() {
  try {
    const { data } = await db.from('admin_config').select('value').eq('key', 'admin_password').single();
    if (data?.value) ADMIN_PASS = data.value;
  } catch(e) { /* use default */ }
}
let adminAuth = false;

document.getElementById('btn-admin-login').addEventListener('click', () => {
  const pass = document.getElementById('inp-admin-pass').value;
  if(pass === ADMIN_PASS) {
    adminAuth = true;
    document.getElementById('admin-login').style.display = 'none';
    document.getElementById('admin-dashboard').style.display = 'block';
    loadConges();
    loadCustomHours();
    loadAdminProducts();
    loadAdminOrders();
    loadBlacklist();
    loadBarbersConfig();
    loadServicesConfig();
    loadCredits();
    // Update stats
    db.from('reservations').select('*', {count:'exact', head:true}).eq('reservation_date', getToday()).neq('status','cancelled').then(({count}) => {
      document.getElementById('stat-today').textContent = count || 0;
    });
    db.from('reservations').select('*', {count:'exact', head:true}).neq('status','cancelled').then(({count}) => {
      document.getElementById('stat-total').textContent = count || 0;
    });
    // Default history dates: last 30 days
    const t = getToday();
    const from = new Date(); from.setDate(from.getDate()-30);
    const fromStr = (() => { const y=from.getFullYear(),m=String(from.getMonth()+1).padStart(2,'0'),d=String(from.getDate()).padStart(2,'0'); return `${y}-${m}-${d}`; })();
    document.getElementById('hist-date-from').value = fromStr;
    document.getElementById('hist-date-to').value = t;
  } else {
    document.getElementById('admin-error').style.display = 'block';
  }
});

document.getElementById('btn-admin-logout').addEventListener('click', () => {
  adminAuth = false;
  document.getElementById('admin-login').style.display = 'flex';
  document.getElementById('admin-dashboard').style.display = 'none';
  document.getElementById('inp-admin-pass').value = '';
  if (!IS_ADMIN_APP) showPage('home');
});




async function cancelBooking(id) {
  await db.from('reservations').update({status: 'cancelled'}).eq('id', id);
  showToast('Réservation annulée | تم الإلغاء', 'error');
  }


