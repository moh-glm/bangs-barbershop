// ── PRODUCTS ──
let currentOrderProduct = null;

async function loadProducts() {
  const { data } = await db.from('products').select('*').order('id');
  const grid = document.getElementById('products-grid');
  const list = document.getElementById('products-list');
  if (!data || data.length === 0) {
    const empty = '<div style="grid-column:1/-1;text-align:center;color:rgba(0,0,0,0.3);font-size:.8rem;padding:1rem">Aucun produit disponible</div>';
    if (grid) grid.innerHTML = empty;
    if (list) list.innerHTML = empty;
    return;
  }
  const cards = data.map(p => `
    <div class="product-card">
      ${p.image_url ? `<img src="${p.image_url}" class="product-img" alt="${p.name}">` : '<div class="product-img-fallback">[visuel]</div>'}
      <div class="product-name">${p.name}</div>
      ${p.description ? `<div class="product-desc">${p.description}</div>` : ''}
      <div class="product-price">${p.price.toLocaleString()} DA</div>
      <div class="product-stock ${p.stock > 0 ? 'in-stock' : 'out'}">${p.stock > 0 ? `En stock (${p.stock})` : 'Rupture de stock'}</div>
      ${p.stock > 0 ? `<button class="product-order-btn" onclick="openOrderModal(${p.id},'${p.name.replace(/'/g,"\\'")}',${p.price},${p.stock})">Commander</button>` : ''}
    </div>
  `).join('');
  if (grid) grid.innerHTML = cards;
  if (list) list.innerHTML = cards;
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

  // Decrease stock
  await db.from('products').update({ stock: currentOrderProduct.stock - orderQty }).eq('id', currentOrderProduct.id);

  showToast('Commande envoyée! ✓', 'success');
  closeOrderModal();
  loadProducts();
  btn.disabled = false;
});

