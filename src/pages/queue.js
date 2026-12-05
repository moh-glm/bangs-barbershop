// ── LIVE QUEUE ──
async function loadLiveQueue() {
  const today = getToday();
  const container = document.getElementById('queue-content');

  // Show instant skeleton while loading
  if (!container.hasChildNodes()) {
    container.innerHTML = `<div class="queue-grid">` +
      (BARBERS.length > 0 ? BARBERS : [{name:'...'},{name:'...'},{name:'...'},{name:'...'}]).map(b => `
        <div class="queue-card" style="background:#f0f0f0;animation:pulse 1s infinite">
          <div style="width:44px;height:44px;border-radius:50%;background:#ddd;flex-shrink:0"></div>
          <div style="flex:1;min-width:0"><div style="height:8px;background:#ddd;border-radius:4px;margin-bottom:4px;width:60%"></div><div style="height:10px;background:#ddd;border-radius:4px;width:40%"></div></div>
        </div>`).join('') + `</div>`;
  }
  const [activeRes, doneRes] = await Promise.all([
    db.from('reservations').select('*').eq('reservation_date', today).in('status', ['confirmed', 'calling']).order('daily_ticket', { ascending: true }),
    db.from('reservations').select('barber').eq('reservation_date', today).eq('status', 'done')
  ]);

  const allData = activeRes.data || [];
  const doneData = doneRes.data || [];

  // Show my ticket banner
  const myTicketBanner = document.getElementById('my-ticket-banner');
  try {
    const stored = localStorage.getItem('my_ticket');
    if (stored) {
      const mt = JSON.parse(stored);
      if (mt.date === today) {
        // Find my position in barber's queue
        const barberData = allData.filter(r => r.barber === mt.barber);
        const myTicket = barberData.find(r => r.id === mt.id);
        // Position = how many tickets are AHEAD of me (smaller number, still active)
        const myNum = myTicket?.daily_ticket || myTicket?.id || 9999;
        const position = myTicket
          ? barberData.filter(r => (r.daily_ticket || r.id) < myNum).length
          : null;
        myTicketBanner.innerHTML = `
          <div class="my-ticket-card">
            <div style="min-width:0">
              <div style="font-size:.5rem;color:rgba(0,0,0,0.4);letter-spacing:.1em;text-transform:uppercase">Mon ticket · ${mt.barber}</div>
              <div style="font-family:'Playfair Display',serif;font-size:1.2rem;color:#111111;font-weight:700;line-height:1.2">#${mt.ticket}</div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              ${position === null ? `<div style="color:rgba(0,0,0,0.3);font-size:.7rem">Terminé</div>` :
                position === 0 ? `<div style="color:#111;font-weight:600;font-size:.75rem">C'est votre tour</div>` :
                `<div style="color:rgba(0,0,0,0.5);font-size:.7rem">${position} avant vous</div>`}
              <button onclick="localStorage.removeItem('my_ticket');loadLiveQueue()" style="background:none;border:none;color:rgba(0,0,0,0.2);cursor:pointer;font-size:.6rem">✕</button>
            </div>
          </div>
        `;
      } else {
        localStorage.removeItem('my_ticket');
        myTicketBanner.innerHTML = '';
      }
    } else {
      myTicketBanner.innerHTML = '';
    }
  } catch(e) {
    myTicketBanner.innerHTML = '';
  }

  container.innerHTML = `<div class="queue-grid">` +
    BARBERS.map(b => {
      const barberData = allData.filter(r => r.barber === b.name);
      const current = barberData.find(r => r.status === 'calling') || barberData[0];
      const total = barberData.length;
      const busy = total > 0;
      const doneCount = doneData.filter(r => r.barber === b.name).length;
      const avatar = b.photo
        ? `<img src="${b.photo}" class="queue-avatar" alt="${b.name}">`
        : `<div class="queue-avatar-fallback">${b.emoji}</div>`;
      const statusMarkup = busy
        ? `<div class="queue-status-row">
            <span class="queue-ticket">#${current.daily_ticket || current.id}</span>
            <div style="display:flex;align-items:center;gap:.5rem">
              ${total > 1 ? `<span class="queue-waiting">+${total-1} attente</span>` : ''}
              <span class="queue-status-pill">En service</span>
            </div>
          </div>`
        : `<div class="queue-status-row"><span class="queue-free">Libre</span></div>`;
      return `
        <div class="queue-card ${busy ? 'busy' : ''}">
          ${avatar}
          <div class="queue-info">
            <div class="queue-name-row">
              <span class="queue-name">${b.name}</span>
              ${doneCount > 0 ? `<span class="queue-done-count">✓ ${doneCount}</span>` : ''}
            </div>
            ${statusMarkup}
          </div>
        </div>
      `;
    }).join('') + `</div>`;
}

// Refresh queue every 30s
setInterval(() => {
  if (document.getElementById('page-home').classList.contains('active')) {
    loadLiveQueue();
  }
}, 30000);

// Realtime refresh for live queue
db.channel('live-queue-channel')
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'reservations'
  }, () => {
    if (document.getElementById('page-home').classList.contains('active')) {
      loadLiveQueue();
    }
  })
  .subscribe();

// ── ACTIVATE ALERTS ──
const VAPID_PUBLIC = 'BERMiRT5JXwFxZDo2pp2rjcfKfo7f464g9znXrNLr2Bn0etaigEL-JPDD1YwLigsozK2QAodpCOrbz5gu1FvpPo';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
}

async function requestPushPermission(reservationId) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const reg = await navigator.serviceWorker.register('/sw.js');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC)
    });
    // Save subscription to reservation
    if (reservationId) {
      await db.from('reservations').update({
        notif_token: JSON.stringify(sub)
      }).eq('id', reservationId);
    }
    // Also setup realtime listener for this reservation
    setupRealtimeListener(reservationId);
  } catch(e) {
  }
}

function setupRealtimeListener(reservationId) {
  if (!reservationId) return;
  // Store reservation ID for this session
  window._myReservationId = reservationId;
  
  db.channel('bangs-calling')
    .on('postgres_changes', {
      event: 'UPDATE',
      schema: 'public',
      table: 'reservations'
    }, payload => {
      // Check if this update is for MY reservation
      if (payload.new?.id === window._myReservationId && payload.new?.status === 'calling') {
        if (navigator.vibrate) navigator.vibrate([300, 100, 300, 100, 300]);
        playNotificationSound();
        showTicketAlert(
          payload.new.daily_ticket || payload.new.id,
          payload.new.client_name,
          payload.new.service,
          payload.new.barber
        );
        // Browser notification if permission granted
        if (Notification.permission === 'granted') {
          new Notification('BANGS Barber Shop 💈', {
            body: `C'est votre tour! Ticket #${payload.new.daily_ticket || payload.new.id}`,
            icon: 'https://i.ibb.co/TM7bCGmD/5888968061031747260-1.jpg',
            vibrate: [300, 100, 300]
          });
        }
      }
    })
    .subscribe((status) => {
    });
}

// Admin: Appeler suivant
document.getElementById('btn-appeler-suivant').addEventListener('click', () => {
  // Show barber select modal instead of prompt (works on mobile)
  const modal = document.getElementById('barber-select-modal');
  const btns = document.getElementById('barber-select-buttons');
  btns.innerHTML = BARBERS.map(b => `
    <button onclick="appellerSuivantPour('${b.name}')" style="padding:.9rem;background:#111111;border:none;color:#ffffff;cursor:pointer;font-family:'DM Sans',sans-serif;font-size:.9rem;font-weight:600;display:flex;align-items:center;gap:.7rem;width:100%">
      ${b.photo ? `<img src="${b.photo}" style="width:32px;height:32px;border-radius:50%;object-fit:cover">` : `<span style="font-size:1.2rem">${b.emoji}</span>`}
      ${b.name}
    </button>
  `).join('');
  modal.style.display = 'flex';
});

function closeBarberModal() {
  document.getElementById('barber-select-modal').style.display = 'none';
}
window.closeBarberModal = closeBarberModal;

async function appellerSuivantPour(barber) {
  closeBarberModal();
  const today = getToday();

  // Mark current 'calling' as done first
  await db.from('reservations')
    .update({ status: 'done' })
    .eq('reservation_date', today)
    .eq('barber', barber)
    .eq('status', 'calling');

  // Get next confirmed — order by daily_ticket (smallest first)
  const { data } = await db.from('reservations')
    .select('*')
    .eq('reservation_date', today)
    .eq('barber', barber)
    .eq('status', 'confirmed')
    .order('daily_ticket', { ascending: true })
    .limit(1);

  if (!data || data.length === 0) {
    showToast(`Aucun client en attente pour ${barber}`, 'error');
        return;
  }

  const next = data[0];
  await db.from('reservations').update({ status: 'calling' }).eq('id', next.id);
  showToast(`🔔 ${next.client_name} appelé! Ticket #${next.daily_ticket || next.id}`, 'success');
    loadLiveQueue();
}
window.appellerSuivantPour = appellerSuivantPour;

