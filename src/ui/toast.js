// ── TOAST ──
function showToast(msg, type='success') {
  const t = document.getElementById('toast');
  // Emoji & decorative glyphs are stripped for the display only (system rule)
  t.textContent = String(msg)
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\s{2,}/g, ' ').trim() || msg;
  t.className = 'toast ' + type + ' show';
  setTimeout(() => t.classList.remove('show'), 3000);
}


