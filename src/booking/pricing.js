// ── SERVICES ──
// Active category shown in the menu tabs (defaults to the first tab: Barbe)
let activeServiceCat = 'Barbe';

function getTotalDuration() {
  return state.selectedServices.reduce((sum, s) => sum + (s.durationMins || 45), 0);
}

// ── PRICE HELPERS ──
const SLOT_BLOCK_MINS = 45;

function parseTimeToMins(t) {
  if (!t) return 0;
  const [h, m] = String(t).slice(0,5).split(':').map(Number);
  return h * 60 + m;
}

function parseServiceNames(serviceStr) {
  if (!serviceStr) return [];
  return String(serviceStr).split(/\s*(?:\+|->|→)\s*/).map(n => n.trim()).filter(Boolean);
}

function parseServicePrice(rawPrice) {
  if (rawPrice == null || rawPrice === '') return null;
  if (typeof rawPrice === 'number') return rawPrice > 0 ? rawPrice : null;
  const s = String(rawPrice).trim();
  if (!s || /à confirmer/i.test(s)) return null;
  const n = parseInt(s.replace(/\D/g, ''), 10);
  return !isNaN(n) && n > 0 ? n : null;
}

function getServiceDurationFromString(serviceStr) {
  const serviceNames = parseServiceNames(serviceStr);
  let dur = 0;
  serviceNames.forEach(name => {
    const svc = SERVICES.find(s => s.name === name) || SERVICES.find(s => s.name.toLowerCase() === name.toLowerCase());
    dur += svc?.durationMins || 45;
  });
  return dur || 45;
}

function slotOverlapsReservation(slot, reservation) {
  if (!reservation || reservation.status === 'cancelled') return false;
  const slotStart = parseTimeToMins(slot);
  const slotEnd = slotStart + SLOT_BLOCK_MINS;
  const resStart = parseTimeToMins(reservation.reservation_time);
  const resEnd = resStart + getServiceDurationFromString(reservation.service);
  return slotStart < resEnd && resStart < slotEnd;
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

// Cache nom → prix rempli depuis SERVICES après chaque refreshDynamicData
let servicesPriceCache = {};

function rebuildServicesPriceCache() {
  servicesPriceCache = {};
  SERVICES.forEach(s => {
    if (s.name) servicesPriceCache[s.name.trim()] = s.price || '';
  });
}

function getServicePrice(name) {
  const n = (name || '').trim();
  if (!n) return '';
  // Exact match
  if (servicesPriceCache[n] !== undefined) return servicesPriceCache[n];
  // Case-insensitive match
  const key = Object.keys(servicesPriceCache).find(k => k.toLowerCase() === n.toLowerCase());
  if (key) return servicesPriceCache[key];
  // Normalized match (ignore spaces/dashes)
  const norm = n.replace(/[\s\-]/g, '').toLowerCase();
  const normKey = Object.keys(servicesPriceCache).find(k => k.replace(/[\s\-]/g, '').toLowerCase() === norm);
  if (normKey) return servicesPriceCache[normKey];
  // Fallback to SERVICES array
  const svc = SERVICES.find(s => s.name === n) || SERVICES.find(s => s.name.toLowerCase() === n.toLowerCase());
  return svc?.price || '';
}

function getTotalPriceTextFromReservationService(serviceStr) {
  if (!serviceStr || !String(serviceStr).trim()) return '—';
  const parts = parseServiceNames(serviceStr);
  if (!parts.length) return '—';
  const objs = parts.map(name => ({ price: getServicePrice(name) }));
  return computePriceSummaryText(objs);
}

