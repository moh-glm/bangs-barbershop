// ── BARBERS CONFIG ──
let barbersConfigCache = [];
async function loadBarbersConfig() {
  const { data } = await db.from('barbers_config').select('*').eq('active', true).order('sort_order');
  const list = document.getElementById('barbers-config-list');
  if (!list) return;
  if (!data || data.length === 0) { barbersConfigCache = []; list.innerHTML = ''; return; }
  barbersConfigCache = data;
  list.innerHTML = data.map(b => `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.6rem .8rem;background:rgba(167,139,250,0.05);border:1px solid rgba(167,139,250,0.15)">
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
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.6rem .8rem;background:rgba(96,165,250,0.05);border:1px solid rgba(96,165,250,0.15)">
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

