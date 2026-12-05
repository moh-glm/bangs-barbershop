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
      price: s.price, img: s.image_url,
      durationMins: s.duration_mins || 45,
      categoryLogo: s.category_logo || null,
      description: s.description || null
    }));
    rebuildServicesPriceCache();
  }
  populateAdminSelects();
  // Re-render booking page if open
  if (document.getElementById('page-booking').classList.contains('active')) {
    renderServices();
  }
}

// ── WALK-IN ──
