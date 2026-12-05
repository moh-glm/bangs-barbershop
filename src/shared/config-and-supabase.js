// ── SUPABASE ──
// Helper — local date string YYYY-MM-DD (not UTC)
function getToday() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth()+1).padStart(2,'0');
  const day = String(d.getDate()).padStart(2,'0');
  return `${y}-${m}-${day}`;
}
const SUPABASE_URL = 'https://rdnptrgktqgdepzscrev.supabase.co';
const SUPABASE_KEY = 'sb_publishable_pKqN66Sd9W5CxxXXnWnXIQ_jUyH8Fts';
const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_KEY);

// Page admin séparée : ouvrir bangs-admin.html (réservé BANGS)
const IS_ADMIN_APP = new URLSearchParams(location.search).get('admin') === '1';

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

