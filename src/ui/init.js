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
