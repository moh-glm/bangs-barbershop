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
  // Luxury motion: champagne flash on summary values (pure presentation)
  ['sum-service','sum-barber','sum-date','sum-time','sum-name','sum-phone','sum-price'].forEach(id => {
    const el = document.getElementById(id);
    if (el && el.textContent.trim() && el.textContent.trim() !== '—') {
      el.classList.remove('sum-flash');
      void el.offsetWidth;
      el.classList.add('sum-flash');
    }
  });
}

function formatDate(str) {
  if(!str) return '—';
  const [y,m,d] = str.split('-');
  return `${d}/${m}/${y}`;
}

