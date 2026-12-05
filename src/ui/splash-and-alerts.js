// ── INTRO / SPLASH (short brand reveal) ──
window.addEventListener('load', async () => {
  if (IS_ADMIN_APP) bootAdminOnlyApp();
  // Load barbers & services + live queue + admin pass in parallel
  await Promise.all([refreshDynamicData(), loadAdminPass()]).catch(()=>{});
  if (!IS_ADMIN_APP) { loadLiveQueue(); } // load live queue right away
  renderServices();
  setupHomeReveals();
  // Populate dynamic admin selects (deferred to ensure function is defined)
  try { populateAdminSelects(); } catch(e) {}
  const splash = document.getElementById('splash');
  const reduceIntroMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (splash) {
    // Cinematic intro ~1s, played once per session — repeat visits skip straight in.
    const introSeen = sessionStorage.getItem('bangs_intro_v3');
    if (reduceIntroMotion || introSeen || splash.style.display === 'none') {
      splash.style.display = 'none';
      document.documentElement.classList.remove('intro-live');
    } else {
      sessionStorage.setItem('bangs_intro_v3', '1');
      setTimeout(() => splash.classList.add('hide'), 850);
      setTimeout(() => {
        splash.style.display = 'none';
        document.documentElement.classList.remove('intro-live');
      }, 1300);
    }
  }
});


const alertedTickets = new Set();

function speakTicket(num) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const msg = new SpeechSynthesisUtterance(`Ticket numéro ${num}`);
  msg.lang = 'fr-FR';
  msg.rate = 0.85;
  msg.pitch = 1;
  msg.volume = 1;
  window.speechSynthesis.speak(msg);
}

function showTicketAlert(ticket, name, service, barber) {
  const overlay = document.getElementById('ticket-alert-overlay');
  document.getElementById('alert-ticket-num').textContent = '#' + ticket;
  document.getElementById('alert-ticket-name').textContent = name;
  document.getElementById('alert-ticket-info').textContent = service + (barber ? ' · ' + barber : '');
  overlay.style.display = 'flex';
  speakTicket(ticket);
  // Auto close after 10s
  setTimeout(() => closeTicketAlert(), 10000);
}

function closeTicketAlert() {
  document.getElementById('ticket-alert-overlay').style.display = 'none';
}
window.closeTicketAlert = closeTicketAlert;

async function checkUpcomingTickets() {
  if (!adminAuth) return;
  const now = new Date();
  const today = getToday();
  const hhmm = now.toTimeString().slice(0,5);

  const { data } = await db.from('reservations')
    .select('*')
    .eq('reservation_date', today)
    .eq('reservation_time', hhmm)
    .eq('status', 'confirmed');

  if (!data) return;
  data.forEach(r => {
    const key = r.id + '-' + hhmm;
    if (!alertedTickets.has(key)) {
      alertedTickets.add(key);
      showTicketAlert(r.daily_ticket || r.id, r.client_name, r.service, r.barber);
    }
  });
}

// Check every 30 seconds
setInterval(checkUpcomingTickets, 30000);

/* ═══════════════════════════════════════════════════════════
   SERVICE WINDOW (per-service sheet) — presentation only.
   Renders from the real SERVICES data and routes every state
   change through the existing selectService() contract.
   ═══════════════════════════════════════════════════════════ */
