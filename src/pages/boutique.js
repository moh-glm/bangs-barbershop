// ── BOUTIQUE ──
let currentProduct = null;
let orderQty = 1;

async function loadProducts() {
  const container = document.getElementById('products-list');
  container.innerHTML = '<div class="loader"><div class="spinner"></div></div>';
  const { data } = await db.from('products').select('*').order('id');
  if (!data || data.length === 0) {
    container.innerHTML = '<div class="empty-state" style="grid-column:span 2"><div class="icon"></div><p>Aucun produit disponible</p></div>';
    return;
  }
  container.innerHTML = data.map(p => `
    <div style="background:#ffffff;border:1px solid var(--border);overflow:hidden">
      ${p.image_url ? `<img src="${p.image_url}" style="width:100%;height:140px;object-fit:cover">` : `<div style="width:100%;height:140px;background:#eeeeee;display:flex;align-items:center;justify-content:center;font-size:2.5rem;display:none">…</div>`}
      <div style="padding:.8rem">
        <div style="font-weight:600;font-size:.85rem;margin-bottom:.3rem">${p.name}</div>
        ${p.description ? `<div style="font-size:.7rem;color:rgba(0,0,0,0.4);margin-bottom:.5rem">${p.description}</div>` : ''}
        <div style="color:#111111;font-weight:700;font-size:.9rem;margin-bottom:.5rem">${p.price} DA</div>
        <div style="font-size:.65rem;color:${p.stock > 0 ? '#cccccc' : '#ff8080'};margin-bottom:.7rem">${p.stock > 0 ? `En stock (${p.stock})` : 'Rupture'}</div>
        ${p.stock > 0 ? `<button onclick="openOrderModal(${p.id}, '${p.name.replace(/'/g,"\\'")}', ${p.stock})" style="width:100%;background:rgba(0,0,0,0.08);border:1px solid rgba(0,0,0,0.2);color:#111111;padding:.6rem;cursor:pointer;font-size:.75rem;font-family:'DM Sans',sans-serif">Commander</button>` : `<button disabled style="width:100%;background:rgba(0,0,0,0.05);border:1px solid var(--border);color:rgba(0,0,0,0.2);padding:.6rem;font-size:.75rem;font-family:'DM Sans',sans-serif;cursor:not-allowed">Indisponible</button>`}
      </div>
    </div>
  `).join('');
}

function openOrderModal(id, name, stock) {
  currentProduct = { id, name, stock };
  orderQty = 1;
  document.getElementById('order-product-name').textContent = name;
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

document.getElementById('btn-order-confirm').addEventListener('click', async () => {
  const name = document.getElementById('order-name').value.trim();
  const phone = document.getElementById('order-phone').value.trim();
  if (!name || !phone) { showToast('Remplissez tous les champs ⚠️', 'error'); return; }
  if (!/^0\d{9}$/.test(phone)) { showToast('Numéro invalide ⚠️', 'error'); return; }

  const btn = document.getElementById('btn-order-confirm');
  btn.disabled = true; btn.textContent = '...';

  const { error } = await db.from('orders').insert({
    client_name: name,
    client_phone: phone,
    product_id: currentProduct.id,
    product_name: currentProduct.name,
    quantity: orderQty
  });

  if (error) {
    showToast('Erreur!', 'error');
  } else {
    // Decrease stock
    await db.rpc('decrement_stock', { product_id: currentProduct.id, qty: orderQty });
    showToast('Commande envoyée! ✓', 'success');
    closeOrderModal();
    loadProducts();
  }
  btn.disabled = false; btn.textContent = '✓ Commander';
});

document.getElementById('nav-boutique').addEventListener('click', () => showPage('boutique'));
window.openOrderModal = openOrderModal;
window.closeOrderModal = closeOrderModal;
window.changeQty = changeQty;

async function blacklistPhone(phone, name) {
  if (!confirm(`Blacklister ${name} (${phone}) ?`)) return;
  const { error } = await db.from('blacklist').insert({ phone, reason: 'Spam/No show' });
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
    <div style="display:flex;justify-content:space-between;align-items:center;padding:.6rem .8rem;background:rgba(255,80,80,0.04);border:1px solid rgba(255,80,80,0.15)">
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
  const phone = document.getElementById('bl-phone').value.trim();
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

