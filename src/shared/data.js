// ── SERVICES ──
let SERVICES = [
  { id:1, name:'Wolf Cut', emoji:'🐺', duration:'45 min', price:'À confirmer', category:'Coupe', img:'https://i.ibb.co/4Z8gBQ7B/1-2-683x1024.jpg' },
  { id:2, name:'Fade', emoji:'✂️', duration:'45 min', price:'À confirmer', category:'Coupe', img:null },
  { id:3, name:'Low Fade', emoji:'💈', duration:'45 min', price:'À confirmer', category:'Coupe', img:null },
  { id:4, name:'Dégradé', emoji:'⚡', duration:'45 min', price:'À confirmer', category:'Coupe', img:null },
  { id:9, name:'Coupe Enfant', emoji:'👦', duration:'30 min', price:'À confirmer', category:'Coupe', img:null },
  { id:5, name:'Barbe', emoji:'🪒', duration:'20 min', price:'À confirmer', category:'Barbe', img:null },
  { id:6, name:'Coupe + Barbe', emoji:'💇', duration:'60 min', price:'À confirmer', category:'Combo', img:null },
  { id:7, name:'Coloration', emoji:'🎨', duration:'60 min', price:'À confirmer', category:'Soin', img:null },
  { id:8, name:'Protéine', emoji:'💊', duration:'1h 30min', price:'À confirmer', category:'Soin', durationMins:90, img:null },
];

// ── BARBERS ──
let BARBERS = [
  { id:1, name:'', emoji:'💈', photo:'https://i.ibb.co/TM7bCGmD/5888968061031747260-1.jpg', instagram:'barber_bangs_dz', speciality:'Dégradé & Barbe' },
  { id:2, name:'Mohamed', emoji:'✂️', photo:'https://i.ibb.co/gZySDM6R/5888968061031747259.jpg', instagram:'barber_bangs_dz', speciality:'Wolf Cut & Fade' },
  { id:3, name:'Nadir', emoji:'🪒', photo:null, instagram:'barber_bangs_dz', speciality:'Low Fade & Coupe' },
  { id:4, name:'Islem', emoji:'⭐', photo:'https://i.ibb.co/vCsBNq5k/5888968061031747258.jpg', instagram:'barber_bangs_dz', speciality:'Coupe & Soin' },
];

// ── TIME SLOTS ──
const ALL_SLOTS = [
  '10:30','11:15','12:00','12:45','13:30','14:15',
  '15:00','15:45','16:30','17:15','18:00','18:45',
  '19:30','20:15','21:00',
];
// Younes exception: preserve his existing schedule including 21:45.
const YOUNES_EXTRA_SLOTS = ['21:45'];

const BARBER_SLOT_EXCEPTIONS = {
  Younes: { minBlockedSlot: '19:30' },
};

function filterSlotsForBarber(slotList, barberName) {
  if (!barberName) return slotList;
  const exception = BARBER_SLOT_EXCEPTIONS[barberName];
  if (!exception) return slotList;
  if (exception.minBlockedSlot) {
    const minBlockedMins = parseTimeToMins(exception.minBlockedSlot);
    return slotList.filter(s => parseTimeToMins(s) < minBlockedMins);
  }
  const blockedSlots = exception.slots || [];
  return slotList.filter(s => !blockedSlots.includes(s));
}

function isSlotAllowedForBarber(time, barberName) {
  // Younes: preserve existing schedule exactly (exception above handles his availability).
  if (barberName === 'Younes') return true;
  // All other barbers: last available slot is 21:00 (21:45 removed).
  return parseTimeToMins(time) <= parseTimeToMins('21:00');
}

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
  blockedDates: [],
  customHours: [],
};

