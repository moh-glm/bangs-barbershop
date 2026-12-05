// ── SUPABASE ──
// Helper — local date string YYYY-MM-DD (not UTC)
function getToday() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const day = String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${day}`;
}

function normalizePhone(phone) {
  if (!phone || phone === 'Walk-in') return phone;
  let p = String(phone).replace(/[\s\-\.\(\)]/g, '');
  if (p.startsWith('+213')) p = '0' + p.slice(4);
  else if (p.startsWith('213') && p.length >= 12) p = '0' + p.slice(3);
  else if (p.length === 9 && /^[567]\d{8}$/.test(p)) p = '0' + p;
  return p;
}

function parseTimeToMins(timeStr) {
  if (!timeStr) return 0;
  const s = String(timeStr).trim();
  const iso = s.match(/T(\d{1,2}):(\d{2})/);
  if (iso) return parseInt(iso[1], 10) * 60 + parseInt(iso[2], 10);
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (m) return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  return 0;
}

function parseServiceNames(serviceStr) {
  if (!serviceStr) return [];
  return String(serviceStr).split(/\s*(?:\+|->|→)\s*/).map(n => n.trim()).filter(Boolean);
}

function findServiceByName(name) {
  const n = (name || '').trim();
  if (!n) return null;
  return SERVICES.find(s => s.name === n) || SERVICES.find(s => s.name.toLowerCase() === n.toLowerCase());
}

function parseServicePrice(rawPrice) {
  if (rawPrice == null || rawPrice === '') return null;
  if (typeof rawPrice === 'number') return rawPrice > 0 ? rawPrice : null;
  const s = String(rawPrice).trim();
  if (!s || /à confirmer/i.test(s)) return null;
  const n = parseInt(s.replace(/\D/g, ''), 10);
  return !isNaN(n) && n > 0 ? n : null;
}

function formatServicePriceFromDb(price) {
  const n = parseServicePrice(price);
  return n ? `${n.toLocaleString('fr-FR')} DA` : 'À confirmer';
}

function normalizeServiceNameForRules(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function isProteinService(service) {
  const name = normalizeServiceNameForRules(service?.name || service);
  return name.includes('proteine') || name.includes('prot');
}

function isExcludedHairCareService(service) {
  const name = normalizeServiceNameForRules(service?.name || service);
  return /(brushing|coloration)/.test(name);
}

function isHairCareService(service) {
  if (isExcludedHairCareService(service)) return false;
  const name = normalizeServiceNameForRules(service?.name || service);
  const category = normalizeServiceNameForRules(service?.category || '');
  return isProteinService(service) ||
    /soins?\s*cheveux/.test(category) ||
    (category.includes('soin') && category.includes('cheveux')) ||
    /(soin|hair\s*care|traitement|keratine|lissage|botox|vitta|coconut|liss)/.test(name);
}

function isHaircutService(service) {
  const name = normalizeServiceNameForRules(service?.name || service);
  const category = normalizeServiceNameForRules(service?.category || '');
  return category === 'coupe' || /(coupe|cut|buzz|fade|degrade|wolf|taper|crop)/.test(name);
}

function isBeardService(service) {
  const name = normalizeServiceNameForRules(service?.name || service);
  const category = normalizeServiceNameForRules(service?.category || '');
  return category === 'barbe' || /(barbe|beard|stubble|shave|rasage|moustache)/.test(name);
}

function getDurationForServices(serviceList) {
  const services = (serviceList || []).filter(Boolean);
  const hasHairCare = services.some(isHairCareService);
  const hasHaircut = services.some(isHaircutService);
  const hasBeard = services.some(isBeardService);
  if (hasHairCare && (hasHaircut || hasBeard)) return 90;
  return services.reduce((sum, s) => sum + (s.durationMins || 45), 0);
}

function getServiceDurationMins(service) {
  const numeric = parseInt(service?.durationMins, 10);
  if (!isNaN(numeric) && numeric > 0) return numeric;
  return getDurationForServices([service]) || 45;
}

function getServiceDurationFromString(serviceStr) {
  const exactService = findServiceByName(serviceStr);
  if (exactService) return getServiceDurationMins(exactService);
  const serviceNames = parseServiceNames(serviceStr);
  const services = serviceNames.map(name => findServiceByName(name) || { name, durationMins: 45 });
  return getDurationForServices(services) || 45;
}

function getReservationDurationMins(reservation) {
  const numeric = parseInt(reservation?.duration_mins, 10);
  const fromService = getServiceDurationFromString(reservation?.service);
  if (!isNaN(numeric) && numeric > 0) return Math.max(numeric, fromService);
  return fromService;
}

function getBookingClosingMins(customHours = state.customHours) {
  const closingMins = 22 * 60 + 30;
  const extra = (customHours || []).filter(h => h.type === 'extra');
  if (!extra.length) return closingMins;
  return Math.max(
    closingMins,
    ...extra.map(e => {
      const mins = parseTimeToMins(e.time_end);
      return String(e.time_end || '').slice(0, 5) === '23:59' ? 24 * 60 : mins;
    })
  );
}

function reservationOverlaps(existing, startMins, durationMins) {
  const exStart = parseTimeToMins(existing.reservation_time);
  const exDur = getReservationDurationMins(existing);
  const endMins = startMins + durationMins;
  const exEnd = exStart + exDur;
  return startMins < exEnd && exStart < endMins;
}

/** Un RDV occupe tout créneau horaire qui chevauche sa durée */
function slotOverlapsReservation(slot, reservation) {
  if (!reservation || reservation.status === 'cancelled') return false;
  const slotStart = parseTimeToMins(slot);
  const slotEnd = slotStart + SLOT_BLOCK_MINS;
  const resStart = parseTimeToMins(reservation.reservation_time);
  const resEnd = resStart + getReservationDurationMins(reservation);
  return slotStart < resEnd && resStart < slotEnd;
}

function buildBookedSlotsFromReservations(reservations, slotList) {
  const booked = new Set();
  slotList.forEach(s => {
    (reservations || []).forEach(r => {
      if (slotOverlapsReservation(s, r)) booked.add(s);
    });
  });
  return [...booked];
}

async function fetchActiveReservations(date, barber) {
  const { data } = await db.from('reservations')
    .select('reservation_time, service')
    .eq('reservation_date', date)
    .eq('barber', barber)
    .in('status', ['confirmed', 'calling']);
  return data || [];
}

async function hasBookingConflict(date, barber, timeStr, durationMins) {
  const existing = await fetchActiveReservations(date, barber);
  const startMins = parseTimeToMins(timeStr);
  return existing.some(r => reservationOverlaps(r, startMins, durationMins));
}

async function isPhoneBlacklisted(phone) {
  const normalized = normalizePhone(phone);
  if (!normalized || normalized === 'Walk-in') return false;
  const { data } = await db.from('blacklist').select('phone');
  return (data || []).some(b => normalizePhone(b.phone) === normalized);
}
const SUPABASE_URL = 'https://rdnptrgktqgdepzscrev.supabase.co';
const SUPABASE_KEY = 'sb_publishable_pKqN66Sd9W5CxxXXnWnXIQ_jUyH8Fts';
const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

const IS_ADMIN_APP = true;

function bootAdminOnlyApp() {
  document.title = 'BANGS Admin';
  const nav = document.querySelector('.bottom-nav');
  if (nav) nav.style.display = 'none';
  const splash = document.getElementById('splash');
  if (splash) splash.style.display = 'none';
  document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
  document.getElementById('page-admin').classList.add('active');
  state.page = 'admin';
}

// ── SERVICES ──
let SERVICES = [
  { id:1, name:'Wolf Cut', emoji:'🐺', duration:'45 min', price:'À confirmer', category:'Coupe', img:'https://i.ibb.co/4Z8gBQ7B/1-2-683x1024.jpg', durationMins:45 },
  { id:2, name:'Fade', emoji:'✂️', duration:'45 min', price:'À confirmer', category:'Coupe', img:null, durationMins:45 },
  { id:3, name:'Low Fade', emoji:'💈', duration:'45 min', price:'À confirmer', category:'Coupe', img:null, durationMins:45 },
  { id:4, name:'Dégradé', emoji:'⚡', duration:'45 min', price:'À confirmer', category:'Coupe', img:null, durationMins:45 },
  { id:9, name:'Coupe Enfant', emoji:'👦', duration:'30 min', price:'À confirmer', category:'Coupe', img:null, durationMins:30 },
  { id:5, name:'Barbe', emoji:'🪒', duration:'20 min', price:'À confirmer', category:'Barbe', img:null, durationMins:20 },
  { id:6, name:'Coupe + Barbe', emoji:'💇', duration:'60 min', price:'À confirmer', category:'Combo', img:null, durationMins:60 },
  { id:7, name:'Coloration', emoji:'🎨', duration:'60 min', price:'À confirmer', category:'Soin', img:null, durationMins:60 },
  { id:8, name:'Protéine', emoji:'💊', duration:'1h 30min', price:'À confirmer', category:'Soin', durationMins:90, img:null },
];

// ── BARBERS ──
let BARBERS = [
  { id:1, name:'Younes', emoji:'💈', photo:'https://i.ibb.co/TM7bCGmD/5888968061031747260-1.jpg', instagram:'barber_bangs_dz', speciality:'Dégradé & Barbe' },
  { id:2, name:'Mohamed', emoji:'✂️', photo:'https://i.ibb.co/gZySDM6R/5888968061031747259.jpg', instagram:'barber_bangs_dz', speciality:'Wolf Cut & Fade' },
  { id:3, name:'Nadir', emoji:'🪒', photo:null, instagram:'barber_bangs_dz', speciality:'Low Fade & Coupe' },
  { id:4, name:'Islem', emoji:'⭐', photo:'https://i.ibb.co/vCsBNq5k/5888968061031747258.jpg', instagram:'barber_bangs_dz', speciality:'Coupe & Soin' },
];

// ── SERVICE PRICE CACHE ──
let servicesPriceCache = {}; // name -> price mapping for fast lookup

function getServicePrice(name) {
  const n = (name || '').trim();
  if (!n) return null;
  
  // First try exact match in cache
  if (servicesPriceCache[n]) return servicesPriceCache[n];
  
  // Try case-insensitive match in cache
  const cacheKey = Object.keys(servicesPriceCache).find(k => 
    k.toLowerCase() === n.toLowerCase()
  );
  if (cacheKey) return servicesPriceCache[cacheKey];
  
  // Try normalized match (remove spaces)
  const normalized = n.replace(/\s+/g, '').toLowerCase();
  const normalizedKey = Object.keys(servicesPriceCache).find(k =>
    k.replace(/\s+/g, '').toLowerCase() === normalized
  );
  if (normalizedKey) return servicesPriceCache[normalizedKey];
  
  // Fall back to searching SERVICES array
  const service = findServiceByName(n);
  return service?.price || null;
}

function updateServicesPriceCache() {
  servicesPriceCache = {};
  if (!SERVICES || SERVICES.length === 0) return;
  SERVICES.forEach(s => {
    if (s.name && s.price) {
      servicesPriceCache[s.name] = s.price;
    }
  });
}

// Initialize service price cache with initial SERVICES
updateServicesPriceCache();

// ── TIME SLOTS ──
const ALL_SLOTS = [
  '10:30','11:15','12:00','12:45','13:30','14:15',
  '15:00','15:45','16:30','17:15','18:00','18:45',
  '19:30','20:15','21:00','22:30',
];
// Younes exception: preserve his existing schedule including 21:45.
const YOUNES_EXTRA_SLOTS = ['21:45'];

function isSlotAllowedForBarber(time, barberName) {
  if (barberName === 'Younes') return true;
  return parseTimeToMins(time) <= parseTimeToMins('21:00');
}
const SLOT_BLOCK_MINS = 45;

// ── STATE ──
let state = {
  page: 'home',
  step: 1,
  selectedService: null,
  selectedServices: [], // multi-select
  selectedBarber: null,
  selectedDate: null,
  selectedTime: null,
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(),
  bookedSlots: [],
  dayReservations: [],
  blockedDates: [],
  customHours: [],
};

// ── NAVIGATION ──
function showPage(p) {
  if (IS_ADMIN_APP && p !== 'admin') return;
  document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
  document.getElementById('page-' + p).classList.add('active');
  if (!IS_ADMIN_APP) {
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    const navEl = document.getElementById('nav-' + p);
    if (navEl) navEl.classList.add('active');
  }
  state.page = p;
  if (p === 'reviews') loadReviews();
  if (p === 'boutique') loadProducts();
  if (p === 'booking' && state.step === 1) { renderServices(); loadBlockedDates(); }
  if (p === 'admin' && adminAuth) { loadConges(); loadCustomHours(); loadAdminProducts(); loadAdminOrders(); loadBlacklist(); }
  if (p === 'home') loadProducts();
}

// ── STEPS ──
function goStep(n) {
  document.querySelectorAll('.step-content').forEach(el => el.classList.remove('active'));
  document.getElementById('step-' + n).classList.add('active');
  updateStepIndicators(n);
  state.step = n;
  if (n === 2) { loadBlockedDates(); loadAndRenderSlots(); }
  if (n === 4) { renderSummary(); }
  window.scrollTo(0,0);
}

function updateStepIndicators(current) {
  for(let i=1;i<=4;i++) {
    const ind = document.getElementById('step-ind-' + i);
    ind.classList.remove('active','done');
    if(i < current) ind.classList.add('done');
    else if(i === current) ind.classList.add('active');
    if(i < 4) {
      const line = document.getElementById('line-' + i);
      line.classList.toggle('done', i < current);
    }
  }
}

// ── SERVICES ──
let openCategory = null;
let expandedService = null;

function getTotalDuration() {
  return getDurationForServices(state.selectedServices);
}

function computePriceSummaryText(serviceList) {
  let total = 0;
  let hasDefinedPrice = false;
  let hasUndefinedPrice = false;
  (serviceList || []).forEach(s => {
    const numeric = parseServicePrice(s?.price);
    if (numeric) {
      total += numeric;
      hasDefinedPrice = true;
    } else {
      hasUndefinedPrice = true;
    }
  });
  if (!hasDefinedPrice && hasUndefinedPrice) return 'À confirmer';
  if (hasDefinedPrice && hasUndefinedPrice) return `${total.toLocaleString('fr-FR')} DA + À confirmer`;
  if (hasDefinedPrice) return `${total.toLocaleString('fr-FR')} DA`;
  return '—';
}

function getSummaryPriceText() {
  return computePriceSummaryText(state.selectedServices);
}

function getTotalPriceTextFromReservationService(serviceStr) {
  if (!serviceStr || !String(serviceStr).trim()) return '—';
  const exactService = findServiceByName(serviceStr);
  if (exactService && parseServicePrice(exactService.price)) {
    return computePriceSummaryText([exactService]);
  }
  const parts = parseServiceNames(serviceStr);
  if (!parts.length) return '—';
  
  // Use cache-aware lookup for each service
  const objs = parts.map(name => {
    const price = getServicePrice(name);
    return { price: price || '' };
  });
  
  return computePriceSummaryText(objs);
}

/** Nom affiché en mode TV */
function tvClientLabel(r) {
  if (!r) return '';
  let name = String(r.client_name || 'Client').trim();
  if (!name || name === 'Walk-in') name = 'Walk-in';
  return `#${r.daily_ticket || r.id} ${name}`;
}

function tvPhoneLine(r) {
  if (!r?.client_phone || r.client_phone === 'Walk-in') return '';
  const raw = String(r.client_phone).replace(/[\s\-.]/g, '');
  if (/^0\d{9}$/.test(raw)) {
    return `📞 ${raw.slice(0, 4)} ${raw.slice(4, 6)} ${raw.slice(6, 8)} ${raw.slice(8)}`;
  }
  return `📞 ${r.client_phone}`;
}

function renderServicesBanner() {
  const banner = document.getElementById('services-banner');
  if (!banner) return;
  if (state.selectedServices.length === 0) {
    banner.style.display = 'none';
    return;
  }
  const totalMins = getTotalDuration();
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  const durStr = h > 0 ? `${h}h${m > 0 ? m + 'min' : ''}` : `${m}min`;
  const names = state.selectedServices.map(s => s.name).join(' + ');
  const isLong = totalMins > 90; // Plus de 2 slots
  
  banner.style.display = 'block';
  banner.style.background = isLong ? '#7f1d1d' : '#111111';
  banner.style.borderLeft = isLong ? '3px solid #fca5a5' : '3px solid #ffffff';
  banner.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center">
      <div>
        <div style="font-size:.7rem;color:rgba(255,255,255,0.5);text-transform:uppercase;letter-spacing:.1em">Sélection</div>
        <div style="font-size:.82rem;font-weight:600;color:#ffffff">${names}</div>
        ${isLong ? `<div style="font-size:.7rem;color:#fca5a5;margin-top:.3rem">⚠️ Durée longue — confirmez avec le salon</div>` : ''}
      </div>
      <div style="text-align:right">
        <div style="font-size:.7rem;color:rgba(255,255,255,0.5)">Durée totale</div>
        <div style="font-size:.9rem;font-weight:700;color:${isLong ? '#fca5a5' : '#ffffff'}">⏱ ${durStr}</div>
      </div>
    </div>
  `;
}

function renderServices() {
  const list = document.getElementById('services-list');
  const categoryOrder = [...new Set(SERVICES.map(s => s.category))].filter(Boolean);
  list.innerHTML = categoryOrder.map(cat => {
    const services = SERVICES.filter(s => s.category === cat);
    if (!services.length) return '';
    const isOpen = openCategory === cat;
    // Get category logo from first service that has one
    const catLogo = services.find(s => s.categoryLogo)?.categoryLogo || null;
    return `
      <div style="border:1px solid var(--border);overflow:hidden;margin-bottom:.5rem">
        <div onclick="toggleCategory('${cat}')" style="display:flex;justify-content:space-between;align-items:center;padding:1rem 1.2rem;cursor:pointer;background:#ffffff;user-select:none">
          <div style="display:flex;align-items:center;gap:.7rem">
            ${catLogo 
              ? `<img src="${catLogo}" style="width:26px;height:26px;object-fit:cover;border-radius:4px">` 
              : ''}
            <span style="font-weight:600;font-size:.95rem">${cat}</span>
          </div>
        </div>
        ${isOpen ? `
          <div style="background:#f0f0f0;display:flex;flex-direction:column;gap:.5rem;padding:.7rem">
            ${services.map(s => {
              const isExpanded = expandedService === s.id;
              const isSelected = state.selectedServices.some(sel => sel.id === s.id);
              return `
                <div style="border:2px solid ${isSelected?'#111111':'var(--border)'};overflow:hidden;background:#ffffff">
                  <div onclick="toggleService(${s.id})" style="display:flex;justify-content:space-between;align-items:center;padding:.8rem 1rem;cursor:pointer">
                    <div style="display:flex;align-items:center;gap:.7rem">
                      <div style="width:20px;height:20px;border:2px solid ${isSelected?'#111':'#ccc'};background:${isSelected?'#111':'transparent'};display:flex;align-items:center;justify-content:center;flex-shrink:0">
                        ${isSelected?'<span style="color:white;font-size:.7rem">✓</span>':''}
                      </div>
                      <span style="font-size:1.1rem">${s.emoji && s.emoji.startsWith('http') ? `<img src="${s.emoji}" style="width:24px;height:24px;object-fit:cover;border-radius:3px;vertical-align:middle">` : s.emoji}</span>
                      <span style="font-size:.85rem;font-weight:500">${s.name}</span>
                    </div>
                  </div>
                  ${isExpanded ? `
                    <div style="border-top:1px solid var(--border)">
                      ${s.img ? `<img src="${s.img}" style="width:100%;height:380px;object-fit:cover;object-position:top;display:block">` : ''}
                      <div style="padding:.8rem 1rem;display:flex;justify-content:space-between;align-items:center">
                        <div>
                          <div style="font-size:.7rem;color:rgba(0,0,0,0.4)">⏱ ${s.duration}</div>
                          ${s.description ? `<div style="font-size:.75rem;color:rgba(0,0,0,0.6);margin-top:.2rem">${s.description}</div>` : ''}
                          <div style="font-size:.9rem;color:#111111;font-weight:700;margin-top:.2rem">${s.price}</div>
                        </div>
                        <button onclick="selectService(${s.id})" style="background:${isSelected?'#111111':'rgba(0,0,0,0.08)'};border:1px solid #111111;color:${isSelected?'#ffffff':'#111111'};padding:.6rem 1.2rem;cursor:pointer;font-family:'DM Sans',sans-serif;font-size:.75rem;font-weight:600">
                          ${isSelected?'✓ Ajouté':'+ Ajouter'}
                        </button>
                      </div>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }).join('');
  renderServicesBanner();
  renderBarbers();
}

function toggleCategory(cat) {
  openCategory = openCategory === cat ? null : cat;
  expandedService = null;
  renderServices();
}

function toggleService(id) {
  expandedService = expandedService === id ? null : id;
  renderServices();
}

window.toggleCategory = toggleCategory;
window.toggleService = toggleService;

function selectService(id) {
  const svc = SERVICES.find(s => s.id === id);
  if (!svc) return;
  const idx = state.selectedServices.findIndex(s => s.id === id);
  if (idx >= 0) {
    state.selectedServices.splice(idx, 1); // deselect
  } else {
    state.selectedServices.push(svc); // add
  }
  // Keep backward compat
  state.selectedService = state.selectedServices[0] || null;
  renderServices();
  checkStep1();
}

function renderBarbers() {
  const list = document.getElementById('barbers-list');
  // Check if currently viewing a Friday when re-rendering barbers
  const viewingFriday = state.selectedDate && new Date(state.selectedDate).getDay() === 5;

  list.innerHTML = BARBERS.map(b => {
    // Younes is unavailable on Fridays
    const isUnavailable = viewingFriday && b.name === 'Younes';
    const isSelected = state.selectedBarber?.id === b.id;

    return `
    <div class="barber-card ${isSelected ? 'selected':''} ${isUnavailable ? 'disabled':''}"
         onclick="${isUnavailable ? '' : `selectBarber(${b.id})`}"
         style="${isUnavailable ? 'opacity:0.4;cursor:not-allowed;' : ''}">
      ${b.photo
        ? `<div class="barber-avatar" style="padding:0;overflow:hidden"><img src="${b.photo}" style="width:100%;height:100%;object-fit:cover;border-radius:50%"></div>`
        : `<div class="barber-avatar">${b.emoji}</div>`}
      <div class="barber-name">${b.name}${isUnavailable ? ' <span style="font-size:.5rem;color:#ff6b6b">(Indisponible vendredi)</span>' : ''}</div>
      ${b.speciality ? `<div style="font-size:.6rem;color:rgba(0,0,0,0.4);text-align:center;margin-top:.2rem">${b.speciality}</div>` : ''}
    </div>
  `;
  }).join('');
}

function selectBarber(id) {
  state.selectedBarber = BARBERS.find(b => b.id === id);
  renderBarbers();
  checkStep1();
}

function checkStep1() {
  document.getElementById('btn-next-1').disabled = !(state.selectedServices.length > 0 && state.selectedBarber);
}

async function loadBlockedDates() {
  const { data } = await db.from('blocked_dates').select('blocked_date, barber');
  const selectedBarber = state.selectedBarber?.name;
  // Block date if: barber=null (all) OR barber matches selected
  state.blockedDates = (data || [])
    .filter(r => !r.barber || !selectedBarber || r.barber === selectedBarber)
    .map(r => r.blocked_date);
  renderCalendar();
}

// ── CALENDAR ──
const MONTHS = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
const DAYS = ['D','L','M','M','J','V','S'];

function renderCalendar() {
  const y = state.calYear, m = state.calMonth;
  document.getElementById('cal-month').textContent = MONTHS[m] + ' ' + y;
  const grid = document.getElementById('cal-grid');
  grid.innerHTML = DAYS.map(d => `<div class="cal-day-name">${d}</div>`).join('');
  const first = new Date(y, m, 1).getDay();
  const days = new Date(y, m+1, 0).getDate();
  const today = new Date(); today.setHours(0,0,0,0);
  for(let i=0;i<first;i++) grid.innerHTML += `<div class="cal-day empty"></div>`;
  for(let d=1;d<=days;d++) {
    const date = new Date(y,m,d);
    const isPast = date < today;
    const dateStr = `${y}-${String(m+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const isSelected = state.selectedDate === dateStr;
    const isBlocked = state.blockedDates.includes(dateStr);

    // Block Fridays for Younes
    const isFriday = date.getDay() === 5;
    const younesBlockedFriday = isFriday && state.selectedBarber?.name === 'Younes';

    const isDisabled = isPast || isBlocked || younesBlockedFriday;
    const blockLabel = younesBlockedFriday ? 'Younes indispo.' : (isBlocked ? 'Fermé' : '');

    grid.innerHTML += `<div class="cal-day ${isDisabled?'disabled':''} ${(isBlocked || younesBlockedFriday)?'blocked':''} ${isSelected?'selected':''} ${date.getTime()===today.getTime()?'today':''}"
      onclick="${isDisabled?'':'selectDate(\''+dateStr+'\')'}">${d}${blockLabel?`<span style="display:block;font-size:.4rem;color:#ff8080">${blockLabel}</span>`:''}</div>`;
  }
}

function prevMonth() {
  if(state.calMonth === 0) { state.calMonth=11; state.calYear--; }
  else state.calMonth--;
  renderCalendar();
}

function nextMonth() {
  if(state.calMonth === 11) { state.calMonth=0; state.calYear++; }
  else state.calMonth++;
  renderCalendar();
}

async function selectDate(dateStr) {
  state.selectedDate = dateStr;
  state.selectedTime = null;
  document.getElementById('btn-next-2').disabled = true;

  // Check if Younes is selected and date is Friday
  const selectedDay = new Date(dateStr).getDay();
  if (state.selectedBarber?.name === 'Younes' && selectedDay === 5) {
    alert('⚠️ Younes n\'est pas disponible le vendredi.\n\nVeuillez choisir un autre jour ou un autre coiffeur.');
    return; // Don't proceed with this date selection
  }

  renderCalendar();
  const slotsWrap = document.getElementById('slots-wrap');
  slotsWrap.style.display = 'block';
  document.getElementById('slots-grid').innerHTML = '<div class="loader"><div class="spinner"></div></div>';
  // Load booked slots + custom hours together
  const [slotsRes, chRes] = await Promise.all([
    db.from('reservations').select('reservation_time, service, status')
      .eq('reservation_date', dateStr)
      .eq('barber', state.selectedBarber?.name || '')
      .neq('status', 'cancelled')
      .neq('status', 'done')
      .in('status', ['confirmed', 'calling']),
    db.from('custom_hours').select('*').eq('date', dateStr).or(`barber.is.null,barber.eq.${state.selectedBarber?.name || ''}`)
  ]);

  const d = new Date(dateStr);
  const isFri = d.getDay() === 5;
  state.dayReservations = slotsRes.data || [];
  state.customHours = chRes.data || [];
  const extra = (state.customHours || []).filter(h => h.type === 'extra');
  const extraSlots = [];
  extra.forEach(h => {
    let [sh, sm] = h.time_start.slice(0,5).split(':').map(Number);
    const [eh, em] = h.time_end.slice(0,5).split(':').map(Number);
    if (sm < 15) sm = 0;
    else if (sm < 45) sm = 30;
    else { sh++; sm = 0; }
    while (sh * 60 + sm < eh * 60 + em) {
      extraSlots.push(`${String(sh % 24).padStart(2,'0')}:${String(sm).padStart(2,'0')}`);
      sm += 30; if (sm >= 60) { sh++; sm -= 60; }
    }
  });
  const baseSlots = (state.selectedBarber?.name === 'Younes') ? [...ALL_SLOTS, ...YOUNES_EXTRA_SLOTS] : ALL_SLOTS;
  const slotList = [...new Set([...(isFri ? [...baseSlots, '14:15'] : baseSlots), ...extraSlots])].sort().filter(s => isSlotAllowedForBarber(s, state.selectedBarber?.name));
  state.bookedSlots = buildBookedSlotsFromReservations(state.dayReservations, slotList);
  renderSlots();
}

async function loadAndRenderSlots() {
  if (state.selectedDate && state.selectedBarber?.name) {
    const { data } = await db.from('reservations').select('reservation_time, service, status')
      .eq('reservation_date', state.selectedDate)
      .eq('barber', state.selectedBarber.name)
      .neq('status', 'cancelled')
      .neq('status', 'done')
      .in('status', ['confirmed', 'calling']);
    state.dayReservations = data || [];
  }
  const { data: chData } = await db.from('custom_hours').select('*').eq('date', state.selectedDate)
    .or(`barber.is.null,barber.eq.${state.selectedBarber?.name || ''}`);
  state.customHours = chData || [];
  const isFri = state.selectedDate && new Date(state.selectedDate).getDay() === 5;
  const extra = (state.customHours || []).filter(h => h.type === 'extra');
  const extraSlots = [];
  extra.forEach(h => {
    let [sh, sm] = h.time_start.slice(0,5).split(':').map(Number);
    const [eh, em] = h.time_end.slice(0,5).split(':').map(Number);
    if (sm < 15) sm = 0;
    else if (sm < 45) sm = 30;
    else { sh++; sm = 0; }
    while (sh * 60 + sm < eh * 60 + em) {
      extraSlots.push(`${String(sh % 24).padStart(2,'0')}:${String(sm).padStart(2,'0')}`);
      sm += 30; if (sm >= 60) { sh++; sm -= 60; }
    }
  });
  const baseSlots = (state.selectedBarber?.name === 'Younes') ? [...ALL_SLOTS, ...YOUNES_EXTRA_SLOTS] : ALL_SLOTS;
  const slotList = [...new Set([...(isFri ? [...baseSlots, '14:15'] : baseSlots), ...extraSlots])].sort().filter(s => isSlotAllowedForBarber(s, state.selectedBarber?.name));
  state.bookedSlots = buildBookedSlotsFromReservations(state.dayReservations || [], slotList);
  renderSlots();
}

function renderSlots() {
  const grid = document.getElementById('slots-grid');
  const d = new Date(state.selectedDate);
  const isFri = d.getDay() === 5;
  const fridayStartMins = 14 * 60 + 15;
  const regularStartMins = 10 * 60;
  const now = new Date();
  const isToday = state.selectedDate === getToday();
  const currentHHMM = now.toTimeString().slice(0,5);

  const blocked = (state.customHours || []).filter(h => h.type === 'block');
  const extra = (state.customHours || []).filter(h => h.type === 'extra');

  // Generate extra slots
  const extraSlots = [];
  extra.forEach(h => {
    let [sh, sm] = h.time_start.slice(0,5).split(':').map(Number);
    const [eh, em] = h.time_end.slice(0,5).split(':').map(Number);
    // Round start to nearest 30min
    if (sm < 15) sm = 0;
    else if (sm < 45) sm = 30;
    else { sh++; sm = 0; }
    while (sh * 60 + sm < eh * 60 + em) {
      const slot = `${String(sh % 24).padStart(2,'0')}:${String(sm).padStart(2,'0')}`;
      extraSlots.push(slot);
      sm += 30; if (sm >= 60) { sh++; sm -= 60; }
    }
  });

  const base = (state.selectedBarber?.name === 'Younes') ? [...ALL_SLOTS, ...YOUNES_EXTRA_SLOTS] : ALL_SLOTS;
  const baseSlots = isFri ? [...base, '14:15'] : base;
  const allSlots = [...new Set([...baseSlots, ...extraSlots])].sort().filter(s => isSlotAllowedForBarber(s, state.selectedBarber?.name));

  const validSlots = allSlots.filter(s => {
    const h = parseInt(s.split(':')[0]);
    const slotMins = parseInt(s.slice(0,2)) * 60 + parseInt(s.slice(3,5));
    const isNight = h >= 23 || h < 4; // after 22:00
    if (isFri && slotMins < fridayStartMins && !extraSlots.includes(s)) return false;
    if (!isFri && slotMins < regularStartMins && !extraSlots.includes(s)) return false;
    if (isNight && !extraSlots.includes(s)) return false;
    if (isToday && s <= currentHHMM) return false;
    const isBlocked = blocked.some(b => {
      const startMins = parseInt(b.time_start.slice(0,2)) * 60 + parseInt(b.time_start.slice(3,5));
      const endMins = parseInt(b.time_end.slice(0,2)) * 60 + parseInt(b.time_end.slice(3,5));
      return slotMins >= startMins && slotMins < endMins;
    });
    if (isBlocked) return false;
    return true;
  });
  const serviceDuration = getTotalDuration() || 45;
  const slotsNeeded = Math.ceil(serviceDuration / 45);
  const h = Math.floor(serviceDuration / 60);
  const m = serviceDuration % 60;
  const durStr = h > 0 ? `${h}h${m > 0 ? m+'min' : ''}` : `${m}min`;

  // Show duration info
  const slotsTitle = document.querySelector('.slots-title');
  if (slotsTitle) slotsTitle.innerHTML = `CRÉNEAUX DISPONIBLES <span style="color:rgba(0,0,0,0.4);font-weight:400;font-size:.6rem">(durée totale: ${durStr})</span>`;

  let maxClosing = getBookingClosingMins(state.customHours);
  maxClosing = Math.max(maxClosing, parseTimeToMins('22:30') + SLOT_BLOCK_MINS);

  // Filter: slot must exist + service must END at or before closing
  const availableSlots = validSlots.filter(s => {
    const slotMins = parseInt(s.slice(0,2)) * 60 + parseInt(s.slice(3,5));
    return slotMins + serviceDuration <= maxClosing;
  });

  grid.innerHTML = availableSlots.map(s => {
    const slotMins = parseInt(s.slice(0,2)) * 60 + parseInt(s.slice(3,5));

    let isBooked = (state.dayReservations || []).some(r => slotOverlapsReservation(s, r));
    if (!isBooked) isBooked = state.bookedSlots.includes(s);

    const isSelected = state.selectedTime === s;
    return `<div class="slot ${isBooked?'booked':''} ${isSelected?'selected':''}" onclick="${isBooked?'':'selectSlot(\''+s+'\')'}">${s}</div>`;
  }).join('');
}

function selectSlot(time) {
  state.selectedTime = time;
  renderSlots();
  document.getElementById('btn-next-2').disabled = false;
}

// ── STEP 3 ──
function validateStep3() {
  const name = document.getElementById('inp-name').value.trim();
  const phone = document.getElementById('inp-phone').value.trim();
  const phoneValid = /^0\d{9}$/.test(phone);
  document.getElementById('btn-next-3').disabled = !(name.length > 1 && phoneValid);
}

// ── SUMMARY ──
function renderSummary() {
  const servicesText = state.selectedServices.map(s => s.name).join(' + ') || '—';
  document.getElementById('sum-service').textContent = servicesText;
  document.getElementById('sum-barber').textContent = state.selectedBarber?.name || '—';
  document.getElementById('sum-date').textContent = formatDate(state.selectedDate);
  document.getElementById('sum-time').textContent = state.selectedTime || '—';
  document.getElementById('sum-name').textContent = document.getElementById('inp-name').value;
  document.getElementById('sum-phone').textContent = document.getElementById('inp-phone').value;
  document.getElementById('sum-price').textContent = getSummaryPriceText();
}

function formatDate(str) {
  if(!str) return '—';
  const [y,m,d] = str.split('-');
  return `${d}/${m}/${y}`;
}

// ── CONFIRM ──
async function confirmBooking() {
  const btn = document.getElementById('btn-confirm');
  btn.disabled = true;
  btn.textContent = 'Enregistrement...';

  const totalDur = getTotalDuration() || 45;
  const selectedMins = parseTimeToMins(state.selectedTime);
  const endMins = selectedMins + totalDur;
  const clientPhone = normalizePhone(document.getElementById('inp-phone').value.trim());
  const clientName = document.getElementById('inp-name').value.trim();
  const serviceStr = state.selectedServices.map(s => s.name).join(' + ');
  const barber = state.selectedBarber?.name;

  const closingMins = Math.max(getBookingClosingMins(state.customHours), parseTimeToMins('22:30') + SLOT_BLOCK_MINS);
  if (!isSlotAllowedForBarber(state.selectedTime, barber)) {
    showToast('Ce créneau n\'est pas disponible pour ce coiffeur ⚠️', 'error');
    btn.disabled = false;
    btn.textContent = '✓ Confirmer le rendez-vous';
    goStep(2);
    return;
  }
  if (endMins > closingMins) {
    const closingText = `${String(Math.floor(closingMins / 60)).padStart(2, '0')}:${String(closingMins % 60).padStart(2, '0')}`;
    showToast(`Ce créneau dépasse l'heure de fermeture (${closingText}) ⚠️`, 'error');
    btn.disabled = false;
    btn.textContent = '✓ Confirmer le rendez-vous';
    goStep(2);
    return;
  }

  if (await isPhoneBlacklisted(clientPhone)) {
    showToast('Réservation impossible ⚠️', 'error');
    btn.disabled = false;
    btn.textContent = '✓ Confirmer le rendez-vous';
    return;
  }

  if (await hasBookingConflict(state.selectedDate, barber, state.selectedTime, totalDur)) {
    showToast('Ce créneau est déjà pris! Choisissez un autre ⚠️', 'error');
    btn.disabled = false;
    btn.textContent = '✓ Confirmer le rendez-vous';
    goStep(2);
    return;
  }

  let insertData = null;
  let insertError = null;

  const { data: rpcResult, error: rpcError } = await db.rpc('create_reservation', {
    p_client_name: clientName,
    p_client_phone: clientPhone,
    p_service: serviceStr,
    p_barber: barber,
    p_reservation_date: state.selectedDate,
    p_reservation_time: state.selectedTime
  });

  if (!rpcError && rpcResult) {
    if (rpcResult.ok) {
      insertData = { id: rpcResult.id, daily_ticket: rpcResult.daily_ticket };
    } else if (rpcResult.error === 'blacklisted') {
      showToast('Réservation impossible ⚠️', 'error');
      btn.disabled = false;
      btn.textContent = '✓ Confirmer le rendez-vous';
      return;
    } else if (rpcResult.error === 'already_booked') {
      showToast('Vous avez déjà une réservation avec ce coiffeur aujourd\'hui! ⚠️', 'error');
      btn.disabled = false;
      btn.textContent = '✓ Confirmer le rendez-vous';
      return;
    } else if (rpcResult.error === 'conflict') {
      showToast('Ce créneau vient d\'être pris! Choisissez un autre ⚠️', 'error');
      btn.disabled = false;
      btn.textContent = '✓ Confirmer le rendez-vous';
      goStep(2);
      return;
    }
  }

  if (!insertData) {
    if (await hasBookingConflict(state.selectedDate, barber, state.selectedTime, totalDur)) {
      showToast('Ce créneau vient d\'être pris! Choisissez un autre ⚠️', 'error');
      btn.disabled = false;
      btn.textContent = '✓ Confirmer le rendez-vous';
      goStep(2);
      return;
    }

    const { data: alreadyBooked } = await db.from('reservations')
      .select('id, client_phone')
      .eq('reservation_date', state.selectedDate)
      .eq('barber', barber)
      .in('status', ['confirmed', 'calling']);
    if ((alreadyBooked || []).some(r => normalizePhone(r.client_phone) === clientPhone)) {
      showToast('Vous avez déjà une réservation avec ce coiffeur aujourd\'hui! ⚠️', 'error');
      btn.disabled = false;
      btn.textContent = '✓ Confirmer le rendez-vous';
      return;
    }

    const { count } = await db.from('reservations')
      .select('*', { count: 'exact', head: true })
      .eq('reservation_date', state.selectedDate)
      .eq('barber', barber)
      .in('status', ['confirmed', 'calling']);
    const dailyTicket = (count || 0) + 1;

    const res = await db.from('reservations').insert({
      client_name: clientName,
      client_phone: clientPhone,
      service: serviceStr,
      barber: barber,
      reservation_date: state.selectedDate,
      reservation_time: state.selectedTime,
      status: 'confirmed',
      daily_ticket: dailyTicket
    }).select('id, daily_ticket').single();
    insertData = res.data;
    insertError = res.error;
  }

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
    const totalPriceText = getSummaryPriceText();
    document.getElementById('success-details').innerHTML = `
      <div style="text-align:center;margin-bottom:1rem;padding:.8rem;background:rgba(0,0,0,0.05);border:1px solid rgba(0,0,0,0.15)">
        <div style="font-size:.6rem;letter-spacing:.3em;color:rgba(0,0,0,0.4);text-transform:uppercase">Votre ticket</div>
        <div style="font-family:'Playfair Display',serif;font-size:2.5rem;color:#111111;font-weight:700">#${insertData?.daily_ticket || insertData?.id || '—'}</div>
        <div style="font-size:.7rem;color:rgba(0,0,0,0.4)">Montrez ce numéro au barbier</div>
      </div>
      <div id="notif-btn-wrap" style="margin-bottom:1rem">
        <button onclick="activateAlerts()" style="width:100%;background:rgba(52,211,153,0.1);border:1px solid rgba(52,211,153,0.4);color:#444444;padding:.8rem;cursor:pointer;font-family:'DM Sans',sans-serif;font-size:.8rem">
          🔔 Activer les alertes — je veux être notifié quand c'est mon tour
        </button>
      </div>
      <div style="display:flex;flex-direction:column;gap:.6rem">
        <div style="display:flex;justify-content:space-between">
          <span style="font-size:.65rem;color:rgba(0,0,0,0.4);text-transform:uppercase;letter-spacing:.1em">Coiffeur</span>
          <span style="font-weight:600;color:#000000">${state.selectedBarber?.name}</span>
        </div>
        <div style="display:flex;justify-content:space-between">
          <span style="font-size:.65rem;color:rgba(0,0,0,0.4);text-transform:uppercase;letter-spacing:.1em">Service</span>
          <span style="font-weight:600">${state.selectedServices.map(s=>s.name).join(' + ')}</span>
        </div>
        <div style="display:flex;justify-content:space-between">
          <span style="font-size:.65rem;color:rgba(0,0,0,0.4);text-transform:uppercase;letter-spacing:.1em">Date</span>
          <span style="font-weight:600">${formatDate(state.selectedDate)}</span>
        </div>
        <div style="display:flex;justify-content:space-between">
          <span style="font-size:.65rem;color:rgba(0,0,0,0.4);text-transform:uppercase;letter-spacing:.1em">Heure</span>
          <span style="font-weight:600;color:#000000">${state.selectedTime}</span>
        </div>
        <div style="display:flex;justify-content:space-between">
          <span style="font-size:.65rem;color:rgba(0,0,0,0.4);text-transform:uppercase;letter-spacing:.1em">Prix total</span>
          <span style="font-weight:700;color:#000000">${totalPriceText}</span>
        </div>
      </div>
    `;
    // Save phone locally for Mes RDV
    localStorage.setItem('bangs_phone', clientPhone);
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

// ── TOAST ──
function showToast(msg, type='success') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast ' + type + ' show';
  setTimeout(() => t.classList.remove('show'), 3000);
}

// ── INIT ──
renderServices();
loadProducts();

document.getElementById('nav-home').addEventListener('click', () => showPage('home'));
document.getElementById('nav-booking').addEventListener('click', () => showPage('booking'));

document.getElementById('nav-hours').addEventListener('click', () => showPage('hours'));

document.getElementById('btn-hero').addEventListener('click', () => showPage('booking'));
document.getElementById('btn-next-1').addEventListener('click', () => goStep(2));
document.getElementById('btn-next-2').addEventListener('click', () => goStep(3));
document.getElementById('btn-next-3').addEventListener('click', () => goStep(4));
document.getElementById('btn-confirm').addEventListener('click', confirmBooking);
document.getElementById('btn-success').addEventListener('click', () => { resetBooking(); showPage('home'); });

document.getElementById('btn-back-2').addEventListener('click', () => goStep(1));
document.getElementById('btn-back-3').addEventListener('click', () => goStep(2));
document.getElementById('btn-back-4').addEventListener('click', () => goStep(3));

document.getElementById('btn-prev-month').addEventListener('click', prevMonth);
document.getElementById('btn-next-month').addEventListener('click', nextMonth);

document.getElementById('inp-name').addEventListener('input', validateStep3);
document.getElementById('inp-phone').addEventListener('input', validateStep3);

// ── REVIEWS ──
let selectedRating = 0;

function setRating(n) {
  selectedRating = n;
  document.querySelectorAll('#star-picker span').forEach((s, i) => {
    s.textContent = i < n ? '★' : '☆';
    s.style.color = i < n ? '#000000' : 'rgba(0,0,0,0.3)';
  });
}

async function loadReviews() {
  const { data } = await db.from('reviews').select('*').order('created_at', {ascending: false}).limit(20);
  const list = document.getElementById('reviews-list');
  if(!data || data.length === 0) {
    list.innerHTML = `<div class="empty-state"><div class="icon">⭐</div><p>Aucun avis pour le moment</p></div>`;
    return;
  }
  list.innerHTML = data.map(r => `
    <div style="background:#ffffff;border:1px solid var(--border);border-left:3px solid #000000;padding:1.2rem;margin-bottom:.8rem">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:.5rem">
        <span style="font-weight:600">${r.client_name}</span>
        <span style="color:#111111;font-size:1rem">${'★'.repeat(r.rating)}${'☆'.repeat(5-r.rating)}</span>
      </div>
      ${r.barber ? `<div style="font-size:.7rem;color:rgba(0,0,0,0.4);margin-bottom:.4rem">💈 ${r.barber}</div>` : ''}
      ${r.comment ? `<div style="font-size:.85rem;color:rgba(0,0,0,0.7)">${r.comment}</div>` : ''}
      <div style="font-size:.65rem;color:rgba(0,0,0,0.3);margin-top:.5rem">${new Date(r.created_at).toLocaleDateString('fr-FR')}</div>
    </div>
  `).join('');
}

document.getElementById('btn-submit-review').addEventListener('click', async () => {
  const name = document.getElementById('rev-name').value.trim();
  const barber = document.getElementById('rev-barber').value;
  const comment = document.getElementById('rev-comment').value.trim();
  if(!name || !selectedRating) {
    showToast('Entrez votre nom et une note ⚠️', 'error');
    return;
  }
  const btn = document.getElementById('btn-submit-review');
  btn.disabled = true;
  const { error } = await db.from('reviews').insert({
    client_name: name,
    rating: selectedRating,
    barber: barber || null,
    comment: comment || null
  });
  if(error) {
    showToast('Erreur!', 'error');
  } else {
    showToast('Merci pour votre avis! ⭐', 'success');
    document.getElementById('rev-name').value = '';
    document.getElementById('rev-comment').value = '';
    document.getElementById('rev-barber').value = '';
    setRating(0);
    loadReviews();
  }
  btn.disabled = false;
});

document.getElementById('nav-reviews').addEventListener('click', () => showPage('reviews'));
window.setRating = setRating;

// ── BOUTIQUE ──
let currentProduct = null;
let orderQty = 1;

async function loadProducts() {
  const container = document.getElementById('products-list');
  container.innerHTML = '<div class="loader"><div class="spinner"></div></div>';
  const { data } = await db.from('products').select('*').order('id');
  if (!data || data.length === 0) {
    container.innerHTML = '<div class="empty-state" style="grid-column:span 2"><div class="icon">🛍️</div><p>Aucun produit disponible</p></div>';
    return;
  }
  container.innerHTML = data.map(p => `
    <div style="background:#ffffff;border:1px solid var(--border);overflow:hidden">
      ${p.image_url ? `<img src="${p.image_url}" style="width:100%;height:140px;object-fit:cover">` : `<div style="width:100%;height:140px;background:#eeeeee;display:flex;align-items:center;justify-content:center;font-size:2.5rem">🛍️</div>`}
      <div style="padding:.8rem">
        <div style="font-weight:600;font-size:.85rem;margin-bottom:.3rem">${p.name}</div>
        ${p.description ? `<div style="font-size:.7rem;color:rgba(0,0,0,0.4);margin-bottom:.5rem">${p.description}</div>` : ''}
        <div style="color:#111111;font-weight:700;font-size:.9rem;margin-bottom:.5rem">${p.price} DA</div>
        <div style="font-size:.65rem;color:${p.stock > 0 ? '#cccccc' : '#ff8080'};margin-bottom:.7rem">${p.stock > 0 ? `✓ En stock (${p.stock})` : '✗ Rupture'}</div>
        ${p.stock > 0 ? `<button onclick="openOrderModal(${p.id}, '${p.name.replace(/'/g,"\\'")}', ${p.stock})" style="width:100%;background:rgba(0,0,0,0.08);border:1px solid rgba(0,0,0,0.2);color:#111111;padding:.6rem;cursor:pointer;font-size:.75rem;font-family:'DM Sans',sans-serif">Commander</button>` : `<button disabled style="width:100%;background:rgba(0,0,0,0.05);border:1px solid var(--border);color:rgba(0,0,0,0.2);padding:.6rem;font-size:.75rem;font-family:'DM Sans',sans-serif;cursor:not-allowed">Indisponible</button>`}
      </div>
    </div>
  `).join('');
}

function openOrderModal(id, name, stock) {
  currentProduct = { id, name, stock };
  orderQty = 1;
  document.getElementById('order-product-name').textContent = '🛍️ ' + name;
  document.getElementById('order-qty').textContent = '1';
  document.getElementById('order-name').value = '';
  document.getElementById('order-phone').value = '';
  document.getElementById('order-modal').style.display = 'block';
}

function closeOrderModal() {
  document.getElementById('order-modal').style.display = 'none';
  currentProduct = null;
}

function changeQty(delta) {
  orderQty = Math.max(1, Math.min(currentProduct?.stock || 1, orderQty + delta));
  document.getElementById('order-qty').textContent = orderQty;
}

// Order confirm is handled once further below (keep a single listener to avoid double inserts).

document.getElementById('nav-boutique').addEventListener('click', () => showPage('boutique'));
window.openOrderModal = openOrderModal;
window.closeOrderModal = closeOrderModal;
window.changeQty = changeQty;

async function blacklistPhone(phone, name) {
  if (!confirm(`Blacklister ${name} (${phone}) ?`)) return;
  const { error } = await db.from('blacklist').insert({ phone: normalizePhone(phone), reason: 'Spam/No show' });
  if (error && error.code === '23505') {
    showToast('Déjà blacklisté!', 'error');
  } else if (error) {
    showToast('Erreur!', 'error');
  } else {
    showToast(`🚫 ${name} blacklisté!`, 'success');
    loadBlacklist();
  }
}
window.blacklistPhone = blacklistPhone;

async function loadBlacklist() {
  const { data } = await db.from('blacklist').select('*').order('created_at', { ascending: false });
  const list = document.getElementById('blacklist-list');
  if (!data || data.length === 0) {
    list.innerHTML = '<div style="font-size:.75rem;color:rgba(0,0,0,0.3);padding:.5rem 0">Aucun numéro blacklisté</div>';
    return;
  }
  list.innerHTML = data.map(b => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.6rem .8rem;background:var(--card);border:1px solid var(--border);border-radius:12px">
      <span style="font-size:.82rem">🚫 ${b.phone} ${b.reason ? `<span style="color:rgba(0,0,0,0.3);font-size:.7rem">· ${b.reason}</span>` : ''}</span>
      <button onclick="removeBlacklist(${b.id})" style="background:none;border:none;color:#888;cursor:pointer;font-size:.8rem">✕ Débloquer</button>
    </div>
  `).join('');
}

async function removeBlacklist(id) {
  await db.from('blacklist').delete().eq('id', id);
  showToast('Numéro débloqué ✓', 'success');
  loadBlacklist();
}
window.removeBlacklist = removeBlacklist;

document.getElementById('btn-add-blacklist').addEventListener('click', async () => {
  const phone = normalizePhone(document.getElementById('bl-phone').value.trim());
  if (!phone) return;
  const { error } = await db.from('blacklist').insert({ phone, reason: 'Manuel' });
  if (error && error.code === '23505') {
    showToast('Déjà blacklisté!', 'error');
  } else if (error) {
    showToast('Erreur!', 'error');
  } else {
    showToast('🚫 Numéro blacklisté!', 'success');
    document.getElementById('bl-phone').value = '';
    loadBlacklist();
  }
});

function populateAdminSelects() {
  const barberOptions = BARBERS.map(b => `<option value="${b.name}">${b.name}</option>`).join('');
  const serviceOptions = SERVICES.map(s => `<option value="${s.name}">${s.name}</option>`).join('');
  
  ['conge-barber', 'ch-barber', 'credit-barber'].forEach(id => {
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
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.5rem .8rem;background:var(--card);border:1px solid var(--border);border-radius:12px">
      <span style="font-size:.85rem;font-weight:600">💈 ${barber}</span>
      <span style="font-size:.9rem;font-weight:700;color:${total > 0 ? '#34d399' : '#111'}">${total > 0 ? '+' : ''}${total.toLocaleString()} DA</span>
    </div>
  `).join('');

  // Individual entries
  const entriesHTML = data.map(c => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.5rem .8rem;background:var(--card);border:1px solid var(--border);border-radius:12px">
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

// ── HISTORIQUE (grille TV) ──
function buildTVGridSection(all, opts) {
  const dateStr = opts.dateStr || getToday();
  const isToday = opts.isToday === true;
  const nowHHMM = opts.nowHHMM || null;
  const title = opts.title || "AUJOURD'HUI";
  const isPastDay = dateStr < getToday();

  // Get custom hours from opts (already loaded)
  const customHours = opts.customHours || [];
  const extraHours = customHours.filter(h => h.type === 'extra');

  // Generate extra slots from custom_hours
  const extraSlots = [];
  extraHours.forEach(h => {
    let [sh, sm] = h.time_start.slice(0,5).split(':').map(Number);
    const [eh, em] = h.time_end.slice(0,5).split(':').map(Number);
    // Round start to nearest 30min
    if (sm < 15) sm = 0;
    else if (sm < 45) sm = 30;
    else { sh++; sm = 0; }
    while (sh * 60 + sm < eh * 60 + em) {
      const slot = `${String(sh % 24).padStart(2,'0')}:${String(sm).padStart(2,'0')}`;
      extraSlots.push(slot);
      sm += 30; if (sm >= 60) { sh++; sm -= 60; }
    }
  });

  // Combine ALL_SLOTS with extra slots and sort
  const allSlots = [...new Set([...ALL_SLOTS, ...YOUNES_EXTRA_SLOTS, ...extraSlots])].sort();

  const CELL_PAD = 'padding:.5rem .7rem';
  const HAIR = '#E5E5EA';
  const GRAY = '#6E6E73';

  const colHeaders = BARBERS.map(b => `
    <div style="flex:1;text-align:center;padding:.6rem .3rem .5rem;border-left:1px solid ${HAIR}">
      ${b.photo
        ? `<img src="${b.photo}" alt="" style="width:clamp(38px,7vh,52px);height:clamp(38px,7vh,52px);border-radius:50%;object-fit:cover;display:block;margin:0 auto .45rem;border:1px solid ${HAIR}">`
        : `<div style="width:clamp(38px,7vh,52px);height:clamp(38px,7vh,52px);border-radius:50%;background:#F5F5F7;display:flex;align-items:center;justify-content:center;margin:0 auto .45rem;font-size:1.05rem;font-weight:600">${(b.name || '?').trim().charAt(0).toUpperCase()}</div>`}
      <div style="font-size:clamp(.72rem,1.55vh,.95rem);font-weight:600;color:#000;letter-spacing:.02em">${b.name || ''}</div>
    </div>
  `).join('');

  const rows = allSlots.map(slot => {
    const isPast = isPastDay || (isToday && nowHHMM && slot < nowHHMM);
    const isCurrent = isToday && nowHHMM && slot === allSlots.find(s => s >= nowHHMM);

    const cells = BARBERS.map(b => {
      const rdvs = all.filter(r =>
        r.barber === b.name && r.status !== 'cancelled' && slotOverlapsReservation(slot, r)
      );
      const rdv = rdvs.find(r => r.status === 'calling')
        || rdvs.find(r => r.status === 'confirmed')
        || rdvs.find(r => r.status === 'done')
        || rdvs.find(r => r.status === 'archived')
        || null;
      const isCalling = rdv?.status === 'calling';
      const isDone = rdv?.status === 'done';
      const isArchived = rdv?.status === 'archived';
      const isConfirmed = rdv?.status === 'confirmed';
      const showRdv = !!rdv;
      const isSlotStart = showRdv && parseTimeToMins(rdv.reservation_time) === parseTimeToMins(slot);
      const tvPrice = showRdv ? getTotalPriceTextFromReservationService(rdv.service) : '';
      const phoneLine = showRdv && isSlotStart ? tvPhoneLine(rdv) : '';
      const canCancel = opts.allowCancel && showRdv && isSlotStart && (rdv.status === 'confirmed' || rdv.status === 'calling');

      const dimmed = (isDone || isArchived || (isPast && (isConfirmed || !isCalling)));
      const nameSize = isCalling ? 'clamp(1.05rem,2.7vh,1.9rem)' : 'clamp(.9rem,2.1vh,1.35rem)';
      const subSize = 'clamp(.6rem,1.3vh,.8rem)';
      let bg = 'transparent';
      if (isCalling) bg = '#007AFF';
      else if (dimmed) bg = 'transparent';
      else if (isConfirmed) bg = 'transparent';
      else if (!showRdv && isCurrent && isToday) bg = '#F5F5F7';

      const nameColor = isCalling ? '#FFFFFF' : dimmed ? '#B0B0B5' : '#000000';
      const subColor = isCalling ? 'rgba(255,255,255,0.9)' : GRAY;
      const priceColor = isCalling ? 'rgba(255,255,255,0.95)' : dimmed ? 'rgba(0,0,0,0.3)' : '#000000';
      const phoneColor = isCalling ? 'rgba(255,255,255,0.85)' : GRAY;
      const leftRule = (isConfirmed && !dimmed) ? '3px solid #007AFF' : '1px solid ' + HAIR;

      const startContent = isSlotStart ? `
            <div style="font-size:${nameSize};font-weight:600;letter-spacing:-.01em;color:${nameColor};padding-right:${canCancel ? '1.6rem' : '0'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${(isDone || isArchived) ? 'text-decoration:line-through' : ''}">${tvClientLabel(rdv)}</div>
            ${phoneLine ? `<div class="tv-phone" style="font-size:${subSize};color:${phoneColor};margin-top:.15rem">${phoneLine}</div>` : ''}
            <div style="font-size:${subSize};color:${isCalling ? 'rgba(255,255,255,0.9)' : GRAY};margin-top:.3rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${rdv.service || ''}</div>
            ${tvPrice ? `<div style="font-size:${subSize};font-weight:600;color:${priceColor};margin-top:.25rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${tvPrice}</div>` : ''}
            ${isConfirmed && tvPrice.includes('À confirmer') ? '' : ''}
            ${isDone ? `<div style="font-size:${subSize};color:${GRAY};margin-top:.15rem">Terminé</div>` : ''}
            ${isArchived ? `<div style="font-size:${subSize};color:#B0B0B5;margin-top:.15rem">Vidé</div>` : ''}
      ` : `
            <div style="font-size:clamp(.68rem,1.5vh,.88rem);font-weight:500;color:${isCalling ? '#FFFFFF' : dimmed ? 'rgba(0,0,0,0.35)' : '#000000'};opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${tvClientLabel(rdv)}</div>
            <div style="font-size:clamp(.55rem,1.15vh,.72rem);color:${isCalling ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.35)'};margin-top:.2rem">Occupé</div>
      `;

      return `
        <div class="${showRdv ? 'tv-cell-filled' : ''}" style="position:relative;flex:1;border-left:${leftRule};${CELL_PAD};min-height:clamp(52px,8vh,88px);background:${bg};display:flex;flex-direction:column;justify-content:${isSlotStart ? 'flex-start' : 'center'}">
          ${canCancel ? `<button type="button" class="tv-cancel-btn${isCalling ? ' is-on-blue' : ''}" title="Annuler la réservation" onclick="cancelBookingFromTV(${rdv.id})">✕</button>` : ''}
          ${showRdv ? startContent : ''}
        </div>
      `;
    }).join('');


    return `
      <div style="display:flex;border-bottom:1px solid ${HAIR};${isCurrent && isToday ? 'background:#F5F5F7;' : ''}">
        <div style="width:clamp(58px,9vw,84px);flex-shrink:0;${CELL_PAD};display:flex;align-items:center;justify-content:flex-start;border-left:none">
          <span style="font-variant-numeric:tabular-nums;font-size:clamp(.8rem,1.9vh,1.05rem);font-variant-numeric:tabular-nums;font-weight:${isCurrent && isToday ? '600' : '400'};color:${isPast ? 'rgba(0,0,0,0.28)' : isCurrent && isToday ? '#000000' : GRAY}">${slot}</span>
        </div>
        ${cells}
      </div>
    `;
  }).join('');

  const active = all.filter(r => r.status !== 'cancelled');
  const totalDone = active.filter(r => r.status === 'done').length;
  const totalCalling = active.filter(r => r.status === 'calling').length;
  const totalConfirmed = active.filter(r => r.status === 'confirmed').length;

  return `
    <div>
      <div style="display:flex;gap:1.6rem;padding:clamp(.55rem,1.4vh,1rem) 0;color:${GRAY};font-size:clamp(.7rem,1.55vh,.92rem);align-items:center;flex-wrap:wrap;border-bottom:1px solid ${HAIR}">
        <span style="font-weight:600;color:#000000;letter-spacing:.08em">${title}</span>
        <span>Terminés <strong style="color:#000000;font-weight:600">${totalDone}</strong></span>
        <span>En cours <strong style="color:#000000;font-weight:600">${totalCalling}</strong></span>
        <span>En attente <strong style="color:#000000;font-weight:600">${totalConfirmed}</strong></span>
        <span style="margin-left:auto">${active.length} RDV</span>
      </div>
      <div style="position:sticky;top:0;z-index:2;background:#FFFFFF;border-bottom:1px solid ${HAIR}">
        <div style="display:flex">
          <div style="width:clamp(58px,9vw,84px);flex-shrink:0"></div>
          ${colHeaders}
        </div>
      </div>
      ${rows}
    </div>
  `;

}

async function renderTVHistorique() {
  const from = document.getElementById('hist-date-from')?.value;
  const to = document.getElementById('hist-date-to')?.value;
  const search = (document.getElementById('hist-search')?.value || '').trim().toLowerCase();
  const grid = document.getElementById('tv-grid-hist');
  const summary = document.getElementById('hist-summary');
  if (!grid || !summary) return;

  grid.innerHTML = '<div class="tv-loading">Chargement...</div>';
  summary.textContent = '';

  let query = db.from('reservations').select('*')
    .order('reservation_date', { ascending: false })
    .order('reservation_time', { ascending: true });
  if (from) query = query.gte('reservation_date', from);
  if (to) query = query.lte('reservation_date', to);
  query = query.limit(500);

  let { data } = await query;
  if (!data) data = [];

  if (search) {
    data = data.filter(r =>
      (r.client_name || '').toLowerCase().includes(search) ||
      (r.client_phone || '').replace(/\s/g, '').includes(search.replace(/\s/g, ''))
    );
  }

  if (data.length === 0) {
    grid.innerHTML = '<div style="padding:2rem;text-align:center;color:rgba(0,0,0,0.4)">Aucun résultat</div>';
    return;
  }

  const done = data.filter(r => r.status === 'done').length;
  const cancelled = data.filter(r => r.status === 'cancelled').length;
  let revenue = 0;
  data.forEach(r => {
    (r.service || '').split(' + ').forEach(name => {
      const svc = SERVICES.find(s => s.name === name.trim());
      if (svc?.price && svc.price !== 'À confirmer') {
        const n = parseInt(String(svc.price).replace(/\s/g, '').replace('DA', ''));
        if (!isNaN(n)) revenue += n;
      }
    });
  });
  summary.innerHTML = `<span style="color:#111;font-weight:600">${data.length} résultats</span> · ✓ ${done} terminés · ✗ ${cancelled} annulés${revenue > 0 ? ` · <strong>${revenue.toLocaleString()} DA</strong>` : ''}`;

  const today = getToday();
  const nowHHMM = new Date().toTimeString().slice(0, 5);
  const byDate = {};
  data.forEach(r => {
    if (!byDate[r.reservation_date]) byDate[r.reservation_date] = [];
    byDate[r.reservation_date].push(r);
  });
  const sortedDates = Object.keys(byDate).sort((a, b) => b.localeCompare(a));

  // Load all custom_hours once
  const { data: allCustomHoursData } = await db.from('custom_hours').select('*');
  const customHoursByDate = {};
  (allCustomHoursData || []).forEach(ch => {
    if (!customHoursByDate[ch.date]) customHoursByDate[ch.date] = [];
    customHoursByDate[ch.date].push(ch);
  });

  grid.style.display = 'block';
  grid.style.overflowY = 'auto';
  grid.innerHTML = sortedDates.map(date => {
    const d = new Date(date + 'T12:00:00');
    const label = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return buildTVGridSection(byDate[date], {
      dateStr: date,
      isToday: date === today,
      nowHHMM: date === today ? nowHHMM : null,
      title: date === today ? "AUJOURD'HUI" : label.toUpperCase(),
      allowCancel: true,
      customHours: customHoursByDate[date] || [],
    });
  }).join('');
}

async function loadHistorique() {
  await renderTVHistorique();
}
window.loadHistorique = loadHistorique;

document.getElementById('btn-hist-search').addEventListener('click', loadHistorique);
document.getElementById('hist-search')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') loadHistorique();
});

// ── BARBERS CONFIG ──
let barbersConfigCache = [];
async function loadBarbersConfig() {
  const { data } = await db.from('barbers_config').select('*').eq('active', true).order('sort_order');
  const list = document.getElementById('barbers-config-list');
  if (!list) return;
  if (!data || data.length === 0) { barbersConfigCache = []; list.innerHTML = ''; return; }
  barbersConfigCache = data;
  list.innerHTML = data.map(b => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.6rem .8rem;background:var(--card);border:1px solid var(--border);border-radius:12px">
      <div style="display:flex;align-items:center;gap:.6rem">
        ${b.photo_url ? `<img src="${b.photo_url}" style="width:28px;height:28px;border-radius:50%;object-fit:cover">` : `<span>${b.emoji||'💈'}</span>`}
        <div>
          <div style="font-size:.82rem;font-weight:600">${b.name}</div>
          ${b.speciality ? `<div style="font-size:.65rem;color:rgba(0,0,0,0.4)">${b.speciality}</div>` : ''}
        </div>
      </div>
      <div style="display:flex;gap:.5rem;align-items:center">
        <button onclick="editBarberPhoto(${b.id})" style="background:none;border:none;color:#60a5fa;cursor:pointer;font-size:.85rem">📷</button>
        <button onclick="deleteBarberConfig(${b.id})" style="background:none;border:none;color:#ff8080;cursor:pointer;font-size:.9rem">✕</button>
      </div>
    </div>
  `).join('');
}

async function editBarberPhoto(id) {
  const barber = barbersConfigCache.find(b => b.id === id);
  if (!barber) { showToast('Coiffeur introuvable ⚠️', 'error'); return; }
  const current = barber.photo_url || '';
  const next = prompt(`Modifier photo de ${barber.name}\nCollez URL image (laisser vide pour supprimer)`, current);
  if (next === null) return;
  const photo_url = next.trim() || null;
  const { error } = await db.from('barbers_config').update({ photo_url }).eq('id', id);
  if (error) { showToast('Erreur mise à jour photo!', 'error'); return; }
  showToast('Photo coiffeur mise à jour ✓', 'success');
  await loadBarbersConfig();
  await refreshDynamicData();
}
window.editBarberPhoto = editBarberPhoto;

async function deleteBarberConfig(id) {
  if (!confirm('Supprimer ce coiffeur?')) return;
  await db.from('barbers_config').update({ active: false }).eq('id', id);
  showToast('Coiffeur supprimé ✓', 'success');
  loadBarbersConfig();
  await refreshDynamicData();
}
window.deleteBarberConfig = deleteBarberConfig;

document.getElementById('btn-add-barber').addEventListener('click', async () => {
  const name = document.getElementById('bc-name').value.trim();
  const speciality = document.getElementById('bc-speciality').value.trim();
  const photo_url = document.getElementById('bc-photo').value.trim() || null;
  if (!name) { showToast('Entrez le nom ⚠️', 'error'); return; }
  const { error } = await db.from('barbers_config').insert({ name, speciality, photo_url });
  if (error) { showToast('Erreur!', 'error'); return; }
  showToast(`💈 ${name} ajouté!`, 'success');
  document.getElementById('bc-name').value = '';
  document.getElementById('bc-speciality').value = '';
  document.getElementById('bc-photo').value = '';
  loadBarbersConfig();
  await refreshDynamicData();
});

// ── SERVICES CONFIG ──
async function loadServicesConfig() {
  const { data } = await db.from('services_config').select('*').eq('active', true).order('sort_order');
  const list = document.getElementById('services-config-list');
  if (!list) return;
  if (!data || data.length === 0) { list.innerHTML = ''; return; }
  list.innerHTML = data.map(s => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.6rem .8rem;background:var(--card);border:1px solid var(--border);border-radius:12px">
      <div style="display:flex;align-items:center;gap:.6rem">
        ${s.emoji && s.emoji.startsWith('http') 
          ? `<img src="${s.emoji}" style="width:24px;height:24px;object-fit:cover;border-radius:3px">` 
          : `<span style="font-size:1.1rem">${s.emoji||'✂️'}</span>`}
        <div>
          <div style="font-size:.82rem;font-weight:600">${s.name}</div>
          <div style="font-size:.65rem;color:rgba(0,0,0,0.4)">${s.category} · ${s.duration} · ${s.price}</div>
        </div>
      </div>
      <div style="display:flex;gap:.5rem;align-items:center">
        <button onclick="editServiceConfig(${s.id},'${(s.name||'').replace(/'/g,"\\'")}','${(s.price||'').replace(/'/g,"\\'")}','${(s.duration||'').replace(/'/g,"\\'")}','${(s.emoji||'').replace(/'/g,"\\'")}','${(s.image_url||'').replace(/'/g,"\\'")}','${(s.category_logo||'').replace(/'/g,"\\'")}','${(s.description||'').replace(/'/g,"\\'")}')" style="background:none;border:none;color:#60a5fa;cursor:pointer;font-size:.85rem">✏️</button>
        <button onclick="deleteServiceConfig(${s.id})" style="background:none;border:none;color:#ff8080;cursor:pointer;font-size:.9rem">✕</button>
      </div>
    </div>
  `).join('');
}

function editServiceConfig(id, name, price, duration, emoji, image_url, category_logo, description) {
  document.getElementById('edit-svc-id').value = id;
  document.getElementById('edit-svc-title').textContent = name;
  // Price: extract number from "500 DA"
  const priceNum = parseInt((price||'').replace(/\D/g,'')) || '';
  document.getElementById('edit-svc-price').value = priceNum;
  // Duration: extract minutes
  const durMatch = (duration||'').match(/(\d+)h(?:(\d+)min)?|(\d+)\s*min/);
  let durMins = 45;
  if (durMatch) {
    if (durMatch[1]) durMins = parseInt(durMatch[1])*60 + (parseInt(durMatch[2])||0);
    else if (durMatch[3]) durMins = parseInt(durMatch[3]);
  }
  document.getElementById('edit-svc-duration').value = durMins;
  document.getElementById('edit-svc-desc').value = description || '';
  document.getElementById('edit-svc-cat-logo').value = category_logo || '';
  document.getElementById('edit-svc-emoji').value = (emoji && emoji.startsWith('http')) ? emoji : '';
  document.getElementById('edit-svc-image').value = image_url || '';
  document.getElementById('edit-service-modal').style.display = 'flex';
}
window.editServiceConfig = editServiceConfig;

function closeEditServiceModal() {
  document.getElementById('edit-service-modal').style.display = 'none';
}
window.closeEditServiceModal = closeEditServiceModal;

async function saveServiceEdit() {
  const id = document.getElementById('edit-svc-id').value;
  const priceRaw = parseInt(document.getElementById('edit-svc-price').value) || 0;
  const price = priceRaw > 0 ? `${priceRaw} DA` : 'À confirmer';
  const durationMins = parseInt(document.getElementById('edit-svc-duration').value) || 45;
  const h = Math.floor(durationMins/60), m = durationMins%60;
  const duration = h > 0 ? `${h}h${m > 0 ? m+'min' : ''}` : `${durationMins} min`;
  const description = document.getElementById('edit-svc-desc').value.trim() || null;
  const category_logo = document.getElementById('edit-svc-cat-logo').value.trim() || null;
  const emoji = document.getElementById('edit-svc-emoji').value.trim() || '✂️';
  const image_url = document.getElementById('edit-svc-image').value.trim() || null;

  const { error } = await db.from('services_config').update({ price, duration, duration_mins: durationMins, description, category_logo, emoji, image_url }).eq('id', id);
  if (error) { showToast('Erreur!', 'error'); return; }
  showToast('Service modifié ✓', 'success');
  closeEditServiceModal();
  loadServicesConfig();
  await refreshDynamicData();
}
window.saveServiceEdit = saveServiceEdit;

async function deleteServiceConfig(id) {
  if (!confirm('Supprimer ce service?')) return;
  await db.from('services_config').update({ active: false }).eq('id', id);
  showToast('Service supprimé ✓', 'success');
  loadServicesConfig();
  await refreshDynamicData();
}
window.deleteServiceConfig = deleteServiceConfig;

document.getElementById('btn-add-service').addEventListener('click', async () => {
  const name = document.getElementById('sc-name').value.trim();
  const category = document.getElementById('sc-category').value;
  const priceRaw = parseInt(document.getElementById('sc-price').value) || 0;
  const durationMinsRaw = parseInt(document.getElementById('sc-duration').value) || 45;
  const price = priceRaw > 0 ? `${priceRaw} DA` : 'À confirmer';
  const h = Math.floor(durationMinsRaw / 60);
  const m = durationMinsRaw % 60;
  const duration = h > 0 ? `${h}h${m > 0 ? m+'min' : ''}` : `${durationMinsRaw} min`;
  const description = document.getElementById('sc-desc').value.trim() || null;
  const category_logo = document.getElementById('sc-cat-logo').value.trim() || null;
  const emojiRaw = document.getElementById('sc-emoji').value.trim();
  const emoji = emojiRaw || '✂️';
  const image_url = document.getElementById('sc-image').value.trim() || null;
  if (!name) { showToast('Entrez le nom ⚠️', 'error'); return; }
  const { error } = await db.from('services_config').insert({ name, category, price, duration, emoji, image_url, duration_mins: durationMinsRaw, category_logo, description });
  if (error) { showToast('Erreur!', 'error'); return; }
  showToast(`✂️ ${name} ajouté!`, 'success');
  ['sc-name','sc-price','sc-duration','sc-desc','sc-cat-logo','sc-emoji','sc-image'].forEach(id => document.getElementById(id).value = '');
  loadServicesConfig();
  await refreshDynamicData();
});

// ── REFRESH DYNAMIC DATA ──
async function refreshDynamicData() {
  const [barbersRes, servicesRes] = await Promise.all([
    db.from('barbers_config').select('*').eq('active', true).order('sort_order'),
    db.from('services_config').select('*').eq('active', true).order('sort_order')
  ]);
  if (barbersRes.data && barbersRes.data.length > 0) {
    BARBERS = barbersRes.data.map(b => ({
      id: b.id, name: b.name, emoji: b.emoji || '💈',
      photo: b.photo_url, speciality: b.speciality
    }));
  }
  if (servicesRes.data && servicesRes.data.length > 0) {
    SERVICES = servicesRes.data.map(s => ({
      id: s.id, name: s.name, emoji: s.emoji || '✂️',
      category: s.category, duration: s.duration,
      price: formatServicePriceFromDb(s.price),
      img: s.image_url,
      durationMins: getServiceDurationMins({ name: s.name, category: s.category, durationMins: s.duration_mins }),
      categoryLogo: s.category_logo || null,
      description: s.description || null
    }));
    updateServicesPriceCache();
  }
  populateAdminSelects();
  // Re-render booking page if open
  if (document.getElementById('page-booking').classList.contains('active')) {
    renderServices();
  }
}

// ── WALK-IN ──
function getWalkinSlotsForBarber(barberName) {
  const now = new Date();
  const isFri = now.getDay() === 5;
  const fridayStartMins = 14 * 60 + 15;
  const regularStartMins = 10 * 60;
  const base = (barberName === 'Younes') ? [...ALL_SLOTS, ...YOUNES_EXTRA_SLOTS] : ALL_SLOTS;
  const walkinSlots = isFri ? [...base, '14:15'] : base;
  return [...new Set(walkinSlots)].sort().filter(s => {
    const slotMins = parseInt(s.slice(0,2)) * 60 + parseInt(s.slice(3,5));
    const inDay = isFri ? slotMins >= fridayStartMins : slotMins >= regularStartMins;
    return inDay && isSlotAllowedForBarber(s, barberName);
  });
}

function openWalkin() {
  // Fill time select with today's slots (barber-dependent; Younes keeps 21:45)
  const barber = document.getElementById('wi-barber') ? document.getElementById('wi-barber').value : '';
  const slots = getWalkinSlotsForBarber(barber);
  const timeSelect = document.getElementById('wi-time');
  timeSelect.innerHTML = slots.map(s => `<option>${s}</option>`).join('');
  const hhmm = new Date().toTimeString().slice(0,5);
  const closest = slots.find(s => s >= hhmm) || slots[slots.length-1] || '';
  timeSelect.value = closest;
  const barberEl = document.getElementById('wi-barber');
  if (barberEl) barberEl.onchange = openWalkin;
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
  const phone = normalizePhone(document.getElementById('wi-phone').value.trim()) || 'Walk-in';
  const barber = document.getElementById('wi-barber').value;
  const service = document.getElementById('wi-service').value;
  const time = document.getElementById('wi-time').value;
  const today = getToday();
  const svc = SERVICES.find(s => s.name === service);
  const durationMins = getServiceDurationMins(svc || { name: service });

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

  if (phone !== 'Walk-in' && await isPhoneBlacklisted(phone)) {
    showToast('Numéro blacklisté — réservation refusée ⚠️', 'error');
    btn.disabled = false;
    btn.textContent = '✓ Enregistrer';
    return;
  }

  if (await hasBookingConflict(today, barber, time, durationMins)) {
    showToast('Ce créneau est déjà pris! ⚠️', 'error');
    btn.disabled = false;
    btn.textContent = '✓ Enregistrer';
    return;
  }

  let error = null;
  const { data: rpcResult, error: rpcError } = await db.rpc('create_reservation', {
    p_client_name: name,
    p_client_phone: phone,
    p_service: service,
    p_barber: barber,
    p_reservation_date: today,
    p_reservation_time: time
  });

  if (!rpcError && rpcResult?.ok) {
    // ok
  } else if (!rpcError && rpcResult && !rpcResult.ok) {
    error = { code: rpcResult.error === 'conflict' ? '23505' : 'blocked' };
  } else {
    const { count: wiCount } = await db.from('reservations')
      .select('*', { count: 'exact', head: true })
      .eq('reservation_date', today)
      .eq('barber', barber)
      .in('status', ['confirmed', 'calling']);
    const wiTicket = (wiCount || 0) + 1;
    const res = await db.from('reservations').insert({
      client_name: name,
      client_phone: phone,
      service: service,
      barber: barber,
      reservation_date: today,
      reservation_time: time,
      status: 'confirmed',
      daily_ticket: wiTicket
    });
    error = res.error;
  }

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

// ── PRODUCTS ──
let currentOrderProduct = null;

async function loadProducts() {
  const { data } = await db.from('products').select('*').order('id');
  const grid = document.getElementById('products-grid');
  if (!data || data.length === 0) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:rgba(0,0,0,0.3);font-size:.8rem;padding:1rem">Aucun produit disponible</div>';
    return;
  }
  grid.innerHTML = data.map(p => `
    <div style="background:#ffffff;border:1px solid var(--border);padding:1rem;display:flex;flex-direction:column;gap:.5rem">
      ${p.image_url ? `<img src="${p.image_url}" style="width:100%;height:120px;object-fit:cover;border-radius:2px">` : '<div style="width:100%;height:80px;background:rgba(0,0,0,0.05);display:flex;align-items:center;justify-content:center;font-size:2rem">🛍</div>'}
      <div style="font-weight:600;font-size:.85rem">${p.name}</div>
      ${p.description ? `<div style="font-size:.7rem;color:rgba(0,0,0,0.4)">${p.description}</div>` : ''}
      <div style="color:#111111;font-weight:700;font-size:.9rem">${p.price.toLocaleString()} DA</div>
      <div style="font-size:.65rem;color:${p.stock > 0 ? '#cccccc' : '#ff8080'}">${p.stock > 0 ? `✓ En stock (${p.stock})` : '✗ Rupture de stock'}</div>
      ${p.stock > 0 ? `<button onclick="openOrderModal(${p.id},'${p.name.replace(/'/g,"\\'")}',${p.price},${p.stock})" style="background:rgba(0,0,0,0.08);border:1px solid rgba(0,0,0,0.2);color:#111111;padding:.6rem;cursor:pointer;font-size:.75rem;font-family:'DM Sans',sans-serif">Commander</button>` : ''}
    </div>
  `).join('');
}

function openOrderModal(id, name, price, stock) {
  currentOrderProduct = { id, name, price, stock };
  orderQty = 1;
  document.getElementById('order-qty').textContent = 1;
  document.getElementById('order-product-info').innerHTML = `<strong>${name}</strong> — <span style="color:#000000">${price.toLocaleString()} DA</span>`;
  document.getElementById('order-name').value = '';
  document.getElementById('order-phone').value = '';
  document.getElementById('order-modal').style.display = 'block';
}

function closeOrderModal() {
  document.getElementById('order-modal').style.display = 'none';
  currentOrderProduct = null;
}
window.closeOrderModal = closeOrderModal;

function changeQty(delta) {
  orderQty = Math.max(1, Math.min(currentOrderProduct?.stock || 1, orderQty + delta));
  document.getElementById('order-qty').textContent = orderQty;
}
window.changeQty = changeQty;

document.getElementById('btn-order-confirm').addEventListener('click', async () => {
  const name = document.getElementById('order-name').value.trim();
  const phone = document.getElementById('order-phone').value.trim();
  if (!name || !phone) { showToast('Remplissez tous les champs ⚠️', 'error'); return; }
  if (!/^0\d{9}$/.test(phone)) { showToast('Numéro invalide ⚠️', 'error'); return; }

  const btn = document.getElementById('btn-order-confirm');
  btn.disabled = true;

  const { error } = await db.from('orders').insert({
    client_name: name,
    client_phone: phone,
    product_id: currentOrderProduct.id,
    product_name: currentOrderProduct.name,
    quantity: orderQty,
    status: 'pending'
  });

  if (error) { showToast('Erreur!', 'error'); btn.disabled = false; return; }

  // Decrease stock (atomic RPC)
  await db.rpc('decrement_stock', { product_id: currentOrderProduct.id, qty: orderQty });

  showToast('Commande envoyée! ✓', 'success');
  closeOrderModal();
  loadProducts();
  btn.disabled = false;
});

// ── ADMIN ORDERS ──
async function loadAdminOrders() {
  const { data } = await db.from('orders').select('*').order('created_at', { ascending: false });
  const container = document.getElementById('admin-orders-list');
  if (!data || data.length === 0) {
    container.innerHTML = '<div style="text-align:center;color:rgba(0,0,0,0.3);font-size:.8rem;padding:1rem">Aucune commande</div>';
    return;
  }
  container.innerHTML = data.map(o => `
    <div style="background:var(--card);border:1px solid var(--border);border-radius:12px;padding:1rem;display:flex;justify-content:space-between;align-items:center;gap:.5rem">
      <div>
        <div style="font-weight:600;font-size:.85rem">${o.product_name} × ${o.quantity}</div>
        <div style="font-size:.75rem;color:rgba(0,0,0,0.5)">${o.client_name} · ${o.client_phone}</div>
        <div style="font-size:.65rem;color:rgba(0,0,0,0.3)">${new Date(o.created_at).toLocaleString('fr-FR')}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:.4rem;align-items:flex-end">
        <span style="font-size:.65rem;padding:.2rem .5rem;background:${o.status === 'done' ? 'rgba(127,255,170,0.1)' : 'rgba(0,0,0,0.05)'};color:${o.status === 'done' ? '#cccccc' : '#000000'}">${o.status === 'done' ? '✓ Livré' : '⏳ En attente'}</span>
        ${o.status !== 'done' ? `<button onclick="markOrderDone(${o.id})" style="background:rgba(127,255,170,0.1);border:1px solid rgba(127,255,170,0.3);color:#cccccc;padding:.3rem .6rem;cursor:pointer;font-size:.65rem">✓ Livré</button>` : ''}
        <button onclick="deleteOrder(${o.id})" style="background:none;border:1px solid rgba(255,80,80,0.3);color:#ff8080;padding:.3rem .6rem;cursor:pointer;font-size:.65rem">🗑</button>
      </div>
    </div>
  `).join('');
}

async function markOrderDone(id) {
  await db.from('orders').update({ status: 'done' }).eq('id', id);
  loadAdminOrders();
}
window.markOrderDone = markOrderDone;

async function deleteOrder(id) {
  await db.from('orders').delete().eq('id', id);
  loadAdminOrders();
}
window.deleteOrder = deleteOrder;

// ── ADMIN PRODUCTS ──
async function loadAdminProducts() {
  const { data } = await db.from('products').select('*').order('id');
  const container = document.getElementById('admin-products-list');
  if (!data || data.length === 0) {
    container.innerHTML = '<div style="text-align:center;color:rgba(0,0,0,0.3);font-size:.8rem;padding:.5rem">Aucun produit</div>';
    return;
  }
  container.innerHTML = data.map(p => `
    <div style="background:var(--card);border:1px solid var(--border);border-radius:12px;padding:.8rem;display:flex;justify-content:space-between;align-items:center;gap:.5rem">
      <div>
        <div style="font-weight:600;font-size:.85rem">${p.name}</div>
        <div style="font-size:.75rem;color:#000000">${p.price.toLocaleString()} DA · Stock: <span style="color:${p.stock > 0 ? '#cccccc' : '#ff8080'}">${p.stock}</span></div>
      </div>
      <div style="display:flex;gap:.4rem;align-items:center">
        <button onclick="updateStock(${p.id},${p.stock},-1)" style="background:rgba(255,80,80,0.1);border:1px solid rgba(255,80,80,0.3);color:#ff8080;width:2rem;height:2rem;cursor:pointer;font-size:1rem">−</button>
        <button onclick="updateStock(${p.id},${p.stock},1)" style="background:rgba(127,255,170,0.1);border:1px solid rgba(127,255,170,0.3);color:#cccccc;width:2rem;height:2rem;cursor:pointer;font-size:1rem">+</button>
        <button onclick="deleteProduct(${p.id})" style="background:none;border:1px solid rgba(255,80,80,0.3);color:#ff8080;padding:.3rem .5rem;cursor:pointer;font-size:.7rem">🗑</button>
      </div>
    </div>
  `).join('');
}

async function updateStock(id, current, delta) {
  const newStock = Math.max(0, current + delta);
  await db.from('products').update({ stock: newStock }).eq('id', id);
  loadAdminProducts();
}
window.updateStock = updateStock;

async function deleteProduct(id) {
  if (!confirm('Supprimer ce produit?')) return;
  await db.from('products').delete().eq('id', id);
  loadAdminProducts();
}
window.deleteProduct = deleteProduct;

document.getElementById('btn-add-product').addEventListener('click', async () => {
  const name = document.getElementById('prod-name').value.trim();
  const price = parseInt(document.getElementById('prod-price').value);
  const stock = parseInt(document.getElementById('prod-stock').value) || 0;
  const desc = document.getElementById('prod-desc').value.trim();
  const img = document.getElementById('prod-img').value.trim();
  if (!name || !price) { showToast('Nom et prix obligatoires ⚠️', 'error'); return; }
  const { error } = await db.from('products').insert({ name, price, stock, description: desc || null, image_url: img || null });
  if (error) { showToast('Erreur!', 'error'); return; }
  showToast('Produit ajouté ✓', 'success');
  document.getElementById('prod-name').value = '';
  document.getElementById('prod-price').value = '';
  document.getElementById('prod-stock').value = '';
  document.getElementById('prod-desc').value = '';
  document.getElementById('prod-img').value = '';
  loadAdminProducts();
  loadProducts();
});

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
    <div style="display:flex;justify-content:space-between;align-items:center;background:var(--card);border:1px solid var(--border);border-radius:12px;padding:.7rem 1rem">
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

// ── CUSTOM HOURS ──
async function loadCustomHours() {
  const { data } = await db.from('custom_hours').select('*').order('date').order('time_start');
  const list = document.getElementById('ch-list');
  if (!data || data.length === 0) { list.innerHTML = '<div style="font-size:.75rem;color:rgba(0,0,0,0.3);text-align:center;padding:.5rem">Aucun horaire custom</div>'; return; }
  list.innerHTML = data.map(r => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.7rem 1rem;background:var(--card);border:1px solid var(--border);border-radius:12px">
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
  const dateStart = document.getElementById('ch-date-start').value;
  const dateEnd = document.getElementById('ch-date-end').value || dateStart;
  const type = document.getElementById('ch-type').value;
  const startRaw = document.getElementById('ch-start').value;
  const endRaw = document.getElementById('ch-end').value;
  if (!dateStart || !startRaw || !endRaw) { showToast('Remplissez tous les champs ⚠️', 'error'); return; }
  if (dateEnd < dateStart) { showToast('La date de fin doit être après la date de début ⚠️', 'error'); return; }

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

  const dates = [];
  const begin = new Date(dateStart);
  const finish = new Date(dateEnd);
  for (let d = new Date(begin); d <= finish; d.setDate(d.getDate() + 1)) {
    dates.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`);
  }

  const insertPromises = [];
  for (const date of dates) {
    if (start >= end) {
      const nextDay = new Date(date);
      nextDay.setDate(nextDay.getDate() + 1);
      const nextDayStr = `${nextDay.getFullYear()}-${String(nextDay.getMonth()+1).padStart(2,'0')}-${String(nextDay.getDate()).padStart(2,'0')}`;
      insertPromises.push(db.from('custom_hours').insert({ date, type, time_start: start, time_end: '23:59:00', barber: chBarber }));
      insertPromises.push(db.from('custom_hours').insert({ date: nextDayStr, type, time_start: '00:00:00', time_end: end, barber: chBarber }));
    } else {
      insertPromises.push(db.from('custom_hours').insert({ date, type, time_start: start, time_end: end, barber: chBarber }));
    }
  }

  const results = await Promise.all(insertPromises);
  if (results.some(r => r.error)) { showToast('Erreur lors de l’application des horaires', 'error'); return; }
  showToast('Plage d’horaires appliquée ✓', 'success');

  document.getElementById('ch-date-start').value = '';
  document.getElementById('ch-date-end').value = '';
  document.getElementById('ch-start').value = '';
  document.getElementById('ch-end').value = '';
  loadCustomHours();
});

// ── ADMIN ──
let ADMIN_PASS = 'Bangs2024!'; // Default fallback

async function loadAdminPass() {
  try {
    const { data } = await db.from('admin_config').select('value').eq('key', 'admin_password').single();
    if (data?.value) ADMIN_PASS = data.value;
  } catch(e) { /* use default */ }
}
let adminAuth = false;

// ── ADMIN WORKSPACE SWITCHING ──
const ADMIN_VIEW_META = {
  dashboard:    { label: 'Tableau de bord', title: 'En direct',      load: loadAdminDashboard },
  attente:      { label: "File d'attente",  title: 'En direct',     load: loadLiveQueue },
  reservations: { label: 'Réservations',    title: 'Clients',       load: loadAdminReservations },
  services:     { label: 'Services',        title: 'Catalogue',     load: loadServicesConfig },
  produits:     { label: 'Produits',        title: 'Stock',         load: loadAdminProducts },
  commandes:    { label: 'Commandes',       title: 'Ordres',        load: loadAdminOrders },
  coiffeurs:    { label: 'Coiffeurs',       title: 'Équipe',        load: loadBarbersConfig },
  credits:      { label: 'Crédits',         title: 'Avances',       load: loadCredits },
  clients:      { label: 'Blacklist',       title: 'Numéros bloqués', load: loadBlacklist },
  planning:     { label: 'Horaires & congés', title: 'Ouverture',   load: () => { loadConges(); loadCustomHours(); } },
  avis:         { label: 'Avis',            title: 'Témoignages',   load: loadReviews },
};

let currentAdminView = 'dashboard';

function switchAdminView(view) {
  if (!ADMIN_VIEW_META[view]) return;
  currentAdminView = view;
  document.querySelectorAll('.adm-view').forEach(v => {
    v.classList.toggle('active', v.dataset.view === view);
  });
  document.querySelectorAll('.adm-nav-item').forEach(b => {
    const on = b.dataset.view === view;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  const meta = ADMIN_VIEW_META[view];
  document.getElementById('adm-view-label').textContent = meta.label;
  document.getElementById('adm-view-title').textContent = meta.title;
  closeAdminSidebar();
  if (typeof meta.load === 'function') {
    try { meta.load(); } catch (e) { console.error(e); }
  }
  const main = document.querySelector('.adm-main');
  if (main) main.scrollTop = 0;
  window.scrollTo(0, 0);
}
window.switchAdminView = switchAdminView;

function openAdminSidebar() {
  document.getElementById('adm-sidebar').classList.add('open');
  document.getElementById('adm-backdrop').classList.add('show');
  document.getElementById('adm-burger').setAttribute('aria-expanded', 'true');
}
function closeAdminSidebar() {
  document.getElementById('adm-sidebar').classList.remove('open');
  document.getElementById('adm-backdrop').classList.remove('show');
  document.getElementById('adm-burger')?.setAttribute('aria-expanded', 'false');
}
window.openAdminSidebar = openAdminSidebar;
window.closeAdminSidebar = closeAdminSidebar;

document.getElementById('adm-burger').addEventListener('click', () => {
  const side = document.getElementById('adm-sidebar');
  side.classList.contains('open') ? closeAdminSidebar() : openAdminSidebar();
});
document.getElementById('adm-backdrop').addEventListener('click', closeAdminSidebar);
document.querySelectorAll('.adm-nav-item').forEach(b => {
  b.addEventListener('click', () => switchAdminView(b.dataset.view));
});

// ── DASHBOARD LOADER (same read ops as the old login-inlined queries) ──
async function loadAdminDashboard() {
  const [{ count: cToday }, { count: cTotal }] = await Promise.all([
    db.from('reservations').select('*', { count: 'exact', head: true }).eq('reservation_date', getToday()).neq('status', 'cancelled'),
    db.from('reservations').select('*', { count: 'exact', head: true }).neq('status', 'cancelled')
  ]);
  document.getElementById('stat-today').textContent = cToday || 0;
  document.getElementById('stat-total').textContent = cTotal || 0;
  loadLiveQueue();
}

// ── RESERVATIONS LIST (read-only reuse of the reservations select + cancel op) ──
let adminResCache = [];
async function loadAdminReservations() {
  const list = document.getElementById('admin-res-list');
  list.innerHTML = '<div class="loader"><div class="spinner"></div></div>';
  const { data } = await db.from('reservations')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(150);
  adminResCache = data || [];
  renderAdminReservations();
}

function renderAdminReservations() {
  const list = document.getElementById('admin-res-list');
  const q = (document.getElementById('admin-res-search')?.value || '').trim().toLowerCase();
  const status = document.getElementById('admin-res-status')?.value || '';
  const filtered = adminResCache.filter(r => {
    const hay = ((r.client_name || '') + ' ' + (r.client_phone || '')).toLowerCase();
    return (!q || hay.includes(q)) && (!status || r.status === status);
  });
  if (filtered.length === 0) {
    list.innerHTML = '<div class="empty-state"><div class="icon">☰</div><p>Aucune réservation trouvée</p></div>';
    return;
  }
  const lang = { confirmed: 'Confirmé', calling: 'Appelé', done: 'Terminé', cancelled: 'Annulé', archived: 'Vidé' };
  list.innerHTML = filtered.map(r => `
    <div style="background:var(--card);border:1px solid var(--border);border-radius:14px;padding:1rem 1.1rem;display:flex;justify-content:space-between;gap:1rem;align-items:flex-start">
      <div style="min-width:0">
        <div style="font-weight:600;font-size:.9rem" onclick="cancelResAdmin(${r.id})">#${r.daily_ticket || r.id} · ${r.client_name}</div>
        <div style="font-size:.78rem;color:var(--ink-2);margin-top:.2rem">${r.service || '—'}</div>
        <div style="font-size:.75rem;color:var(--ink-3);margin-top:.3rem">${formatDate(r.reservation_date)} · ${r.reservation_time?.slice(0,5) || ''} · ${r.barber || '—'} · ${r.client_phone || ''}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:.45rem;align-items:flex-end;flex-shrink:0">
        <span style="font-size:.68rem;padding:.25rem .6rem;border-radius:99px;background:var(--card2);border:1px solid var(--border)">${lang[r.status] || r.status}</span>
        ${r.status === 'confirmed' || r.status === 'calling' ? `<button type="button" onclick="cancelResAdmin(${r.id})" style="background:none;border:1px solid rgba(215,0,21,0.25);color:var(--warn);border-radius:8px;padding:.35rem .7rem;font-family:inherit;font-size:.72rem;cursor:pointer">Annuler</button>` : ''}
      </div>
    </div>
  `).join('');
}
document.getElementById('admin-res-search')?.addEventListener('input', renderAdminReservations);
document.getElementById('admin-res-status')?.addEventListener('change', renderAdminReservations);

async function cancelResAdmin(id) {
  if (!confirm('Annuler cette réservation ? La place sera libérée.')) return;
  await cancelBooking(id);
  try { loadAdminReservations(); } catch (e) {}
}
window.cancelResAdmin = cancelResAdmin;
window.loadAdminReservations = loadAdminReservations;

// ── REFRESH BUTTON (reload the active workspace) ──
document.getElementById('btn-admin-refresh').addEventListener('click', () => {
  const meta = ADMIN_VIEW_META[currentAdminView];
  if (meta && typeof meta.load === 'function') {
    try { meta.load(); } catch (e) { console.error(e); }
  }
  loadAdminDashboard();
  showToast('Actualisé ✓', 'success');
});

document.getElementById('btn-admin-login').addEventListener('click', () => {
  const pass = document.getElementById('inp-admin-pass').value;
  if(pass === ADMIN_PASS) {
    adminAuth = true;
    document.getElementById('admin-login').style.display = 'none';
    document.getElementById('admin-dashboard').style.display = 'block';
    // Prime every workspace's data once, then open the dashboard
    loadConges(); loadCustomHours();
    loadAdminProducts(); loadAdminOrders();
    loadBlacklist(); loadBarbersConfig();
    loadServicesConfig(); loadCredits();
    loadReviews();
    switchAdminView('dashboard');
  } else {
    document.getElementById('admin-error').style.display = 'block';
  }
});

document.getElementById('inp-admin-pass').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('btn-admin-login').click();
});

document.getElementById('btn-admin-logout').addEventListener('click', () => {
  adminAuth = false;
  document.getElementById('admin-login').style.display = 'flex';
  document.getElementById('admin-dashboard').style.display = 'none';
  document.getElementById('inp-admin-pass').value = '';
});




async function cancelBookingFromTV(id) {
  if (!confirm('Annuler cette réservation ? La place sera libérée.')) return;
  await cancelBooking(id);
}
window.cancelBookingFromTV = cancelBookingFromTV;

async function cancelBooking(id) {
  await db.from('reservations').update({status: 'cancelled'}).eq('id', id);
  showToast('Réservation annulée | تم الإلغاء', 'error');
  refreshTVIfOpen();
  try { loadLiveQueue(); } catch (e) {}
}

function refreshTVIfOpen() {
  const tv = document.getElementById('tv-mode');
  if (!tv?.classList.contains('active')) return;
  if (tvView === 'today') renderTVMode();
  else if (tvView === 'history') renderTVHistorique();
}


// ── TV MODE ──
let tvInterval = null;
let tvView = 'today';

function initTvHistDefaults() {
  const fromEl = document.getElementById('hist-date-from');
  const toEl = document.getElementById('hist-date-to');
  if (!fromEl || !toEl || fromEl.value) return;
  const t = getToday();
  const from = new Date();
  from.setDate(from.getDate() - 30);
  const y = from.getFullYear(), m = String(from.getMonth() + 1).padStart(2, '0'), d = String(from.getDate()).padStart(2, '0');
  fromEl.value = `${y}-${m}-${d}`;
  toEl.value = t;
}

function switchTVView(view) {
  tvView = view;
  document.getElementById('tv-tab-today').classList.toggle('active', view === 'today');
  document.getElementById('tv-tab-hist').classList.toggle('active', view === 'history');
  document.getElementById('tv-filters').classList.toggle('open', view === 'history');
  document.getElementById('tv-today-panel').classList.toggle('hidden', view !== 'today');
  document.getElementById('tv-hist-panel').classList.toggle('hidden', view !== 'history');
  if (view === 'today') {
    renderTVMode();
    startTVRefresh();
  } else {
    if (tvInterval) clearInterval(tvInterval);
    initTvHistDefaults();
    renderTVHistorique();
  }
}

function openTVMode() {
  document.getElementById('tv-mode').classList.add('active');
  switchTVView('today');
}

function closeTVMode() {
  document.getElementById('tv-mode').classList.remove('active');
  if (tvInterval) clearInterval(tvInterval);
  tvView = 'today';
}

function startTVRefresh() {
  if(tvInterval) clearInterval(tvInterval);
  // Progress bar animation
  const bar = document.getElementById('tv-progress');
  bar.style.width = '0%';
  setTimeout(() => { bar.style.width = '100%'; }, 100);
  tvInterval = setInterval(() => {
    if (tvView !== 'today') return;
    renderTVMode();
    bar.style.transition = 'none';
    bar.style.width = '0%';
    setTimeout(() => { bar.style.transition = 'width 30s linear'; bar.style.width = '100%'; }, 100);
  }, 30000);
}

async function renderTVMode() {
  if (tvView !== 'today') return;
  const now = new Date();
  document.getElementById('tv-clock').textContent = now.toLocaleTimeString('fr-FR', {hour:'2-digit',minute:'2-digit'});
  document.getElementById('tv-date').textContent = now.toLocaleDateString('fr-FR', {weekday:'long', day:'numeric', month:'long'});

  const today = getToday();
  const { data } = await db.from('reservations').select('*')
    .eq('reservation_date', today)
    .neq('status', 'cancelled')
    .order('reservation_time', {ascending: true});

  const all = data || [];
  const nowHHMM = now.toTimeString().slice(0,5);

  const grid = document.getElementById('tv-grid');
  grid.style.display = 'block';
  grid.style.overflowY = 'auto';
  grid.innerHTML = buildTVGridSection(all, {
    dateStr: today,
    isToday: true,
    nowHHMM,
    title: "AUJOURD'HUI",
    allowCancel: true,
  });
}

document.getElementById('btn-tv-mode').addEventListener('click', openTVMode);
document.getElementById('tv-tab-today').addEventListener('click', () => switchTVView('today'));
document.getElementById('tv-tab-hist').addEventListener('click', () => switchTVView('history'));

// Update TV clock every minute
setInterval(() => {
  if(document.getElementById('tv-mode').classList.contains('active')) {
    const now = new Date();
    document.getElementById('tv-clock').textContent = now.toLocaleTimeString('fr-FR', {hour:'2-digit',minute:'2-digit'});
  }
}, 60000);

// ── GLOBALS for onclick ──
window.selectService = selectService;
window.selectDate = selectDate;
window.selectSlot = selectSlot;
window.selectBarber = selectBarber;
window.cancelBooking = cancelBooking;
async function deleteBooking(id) { /* removed */ }
window.deleteBooking = deleteBooking;
window.showPage = showPage;
window.goStep = goStep;
window.confirmBooking = confirmBooking;
window.resetBooking = resetBooking;
window.validateStep3 = validateStep3;
window.prevMonth = prevMonth;
window.nextMonth = nextMonth;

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

// ── LIVE QUEUE ──
async function loadLiveQueue() {
  const today = getToday();
  const container = document.getElementById('queue-content');
  
  // Show instant skeleton while loading
  if (!container.hasChildNodes()) {
    container.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:.4rem">` +
      (BARBERS.length > 0 ? BARBERS : [{name:'...'},{name:'...'},{name:'...'},{name:'...'}]).map(b => `
        <div style="background:#f0f0f0;padding:.4rem .6rem;display:flex;align-items:center;gap:.5rem;animation:pulse 1s infinite">
          <div style="width:28px;height:28px;border-radius:50%;background:#ddd;flex-shrink:0"></div>
          <div style="flex:1"><div style="height:8px;background:#ddd;border-radius:4px;margin-bottom:4px;width:60%"></div><div style="height:10px;background:#ddd;border-radius:4px;width:40%"></div></div>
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
          <div style="background:rgba(0,0,0,0.06);border:1px solid rgba(0,0,0,0.15);padding:.5rem .8rem;margin-bottom:.5rem;display:flex;justify-content:space-between;align-items:center">
            <div>
              <div style="font-size:.5rem;color:rgba(0,0,0,0.4);letter-spacing:.1em;text-transform:uppercase">Mon ticket · ${mt.barber}</div>
              <div style="font-family:'Playfair Display',serif;font-size:1.2rem;color:#111111;font-weight:700;line-height:1.2">#${mt.ticket}</div>
            </div>
            <div style="text-align:right">
              ${position === null ? `<div style="color:rgba(0,0,0,0.3);font-size:.7rem">Terminé ✓</div>` :
                position === 0 ? `<div style="color:#111;font-weight:600;font-size:.75rem">C'est votre tour! 🔔</div>` :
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

  container.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:.4rem">` +
    BARBERS.map(b => {
      const barberData = allData.filter(r => r.barber === b.name);
      const current = barberData.find(r => r.status === 'calling') || barberData[0];
      const total = barberData.length;
      const busy = total > 0;
      const doneCount = doneData.filter(r => r.barber === b.name).length;
      return `
        <div style="background:${busy ? '#111111' : '#ffffff'};border:1px solid ${busy ? '#111' : 'rgba(0,0,0,0.1)'};padding:.7rem .9rem;display:flex;align-items:center;gap:.7rem">
          ${b.photo 
            ? `<img src="${b.photo}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;flex-shrink:0">`
            : `<div style="width:52px;height:52px;border-radius:50%;background:${busy?'rgba(255,255,255,0.1)':'#eee'};display:flex;align-items:center;justify-content:center;font-size:1.4rem;flex-shrink:0">${b.emoji}</div>`}
          <div style="flex:1;min-width:0">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <div style="font-size:.85rem;font-weight:600;color:${busy ? '#ffffff' : '#111'}">${b.name}</div>
              ${doneCount > 0 ? `<div style="font-size:.65rem;color:${busy?'rgba(255,255,255,0.4)':'#bbb'}">✓${doneCount}</div>` : ''}
            </div>
            ${current
              ? `<div style="display:flex;justify-content:space-between;align-items:center">
                  <div style="font-family:'Playfair Display',serif;font-size:1.3rem;font-weight:700;color:#ffffff">#${current.daily_ticket || current.id}</div>
                  ${total > 1 ? `<div style="font-size:.65rem;color:rgba(255,255,255,0.5)">+${total-1} en attente</div>` : ''}
                 </div>`
              : `<div style="font-size:.78rem;color:#888">✓ Libre</div>`
            }
          </div>
        </div>
      `;
    }).join('') + `</div>`;
}

// Refresh queue every 30s (site home or admin "File d'attente" workspace)
function queueRefreshNeeded() {
  if (document.getElementById('page-home').classList.contains('active')) return true;
  return !!(adminAuth && document.getElementById('view-attente')?.classList.contains('active'));
}
setInterval(() => {
  if (queueRefreshNeeded()) loadLiveQueue();
}, 30000);

// Realtime refresh mode TV
db.channel('tv-mode-channel')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'reservations' }, () => {
    refreshTVIfOpen();
  })
  .subscribe();

// Realtime refresh for live queue
db.channel('live-queue-channel')
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'reservations'
  }, () => {
    if (queueRefreshNeeded()) loadLiveQueue();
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

// ── SPLASH SCREEN ──
window.addEventListener('load', async () => {
  bootAdminOnlyApp();
  await Promise.all([refreshDynamicData(), loadAdminPass()]).catch(()=>{});
  // Re-render if booking page active
  renderServices();
  // Populate dynamic admin selects (deferred to ensure function is defined)
  try { populateAdminSelects(); } catch(e) {}
  const logo = document.getElementById('splash-logo');
  const bar = document.getElementById('splash-bar');
  const splash = document.getElementById('splash');

  // Animate in
  setTimeout(() => {
    logo.style.opacity = '1';
    logo.style.transform = 'scale(1)';
  }, 100);

  setTimeout(() => {
    bar.style.width = '120px';
  }, 400);

  // Fade out
  setTimeout(() => {
    splash.style.opacity = '0';
    splash.style.transition = 'opacity .5s ease';
  }, 1800);

  setTimeout(() => {
    splash.style.display = 'none';
  }, 2300);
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

