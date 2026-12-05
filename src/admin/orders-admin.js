// ── ADMIN ORDERS ──
async function loadAdminOrders() {
  const { data } = await db.from('orders').select('*').order('created_at', { ascending: false });
  const container = document.getElementById('admin-orders-list');
  if (!data || data.length === 0) {
    container.innerHTML = '<div style="text-align:center;color:rgba(0,0,0,0.3);font-size:.8rem;padding:1rem">Aucune commande</div>';
    return;
  }
  container.innerHTML = data.map(o => `
    <div style="background:#eeeeee;border:1px solid var(--border);border-left:3px solid ${o.status === 'done' ? '#cccccc' : '#000000'};padding:1rem;display:flex;justify-content:space-between;align-items:center;gap:.5rem">
      <div>
        <div style="font-weight:600;font-size:.85rem">${o.product_name} × ${o.quantity}</div>
        <div style="font-size:.75rem;color:rgba(0,0,0,0.5)">${o.client_name} · ${o.client_phone}</div>
        <div style="font-size:.65rem;color:rgba(0,0,0,0.3)">${new Date(o.created_at).toLocaleString('fr-FR')}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:.4rem;align-items:flex-end">
        <span style="font-size:.65rem;padding:.2rem .5rem;background:${o.status === 'done' ? 'rgba(127,255,170,0.1)' : 'rgba(0,0,0,0.05)'};color:${o.status === 'done' ? '#cccccc' : '#000000'}">${o.status === 'done' ? '✓ Livré' : '⏳ En attente'}</span>
        ${o.status !== 'done' ? `<button onclick="markOrderDone(${o.id})" style="background:rgba(127,255,170,0.1);border:1px solid rgba(127,255,170,0.3);color:#cccccc;padding:.3rem .6rem;cursor:pointer;font-size:.65rem">✓ Livré</button>` : ''}
        <button onclick="deleteOrder(${o.id})" style="background:none;border:1px solid rgba(255,80,80,0.3);color:#ff8080;padding:.3rem .6rem;cursor:pointer;font-size:.65rem">🗑</button>
      </div>
    </div>
  `).join('');
}

async function markOrderDone(id) {
  await db.from('orders').update({ status: 'done' }).eq('id', id);
  loadAdminOrders();
}
window.markOrderDone = markOrderDone;

async function deleteOrder(id) {
  await db.from('orders').delete().eq('id', id);
  loadAdminOrders();
}
window.deleteOrder = deleteOrder;

// ── ADMIN PRODUCTS ──
async function loadAdminProducts() {
  const { data } = await db.from('products').select('*').order('id');
  const container = document.getElementById('admin-products-list');
  if (!data || data.length === 0) {
    container.innerHTML = '<div style="text-align:center;color:rgba(0,0,0,0.3);font-size:.8rem;padding:.5rem">Aucun produit</div>';
    return;
  }
  container.innerHTML = data.map(p => `
    <div style="background:#eeeeee;border:1px solid var(--border);padding:.8rem;display:flex;justify-content:space-between;align-items:center;gap:.5rem">
      <div>
        <div style="font-weight:600;font-size:.85rem">${p.name}</div>
        <div style="font-size:.75rem;color:#000000">${p.price.toLocaleString()} DA · Stock: <span style="color:${p.stock > 0 ? '#cccccc' : '#ff8080'}">${p.stock}</span></div>
      </div>
      <div style="display:flex;gap:.4rem;align-items:center">
        <button onclick="updateStock(${p.id},${p.stock},-1)" style="background:rgba(255,80,80,0.1);border:1px solid rgba(255,80,80,0.3);color:#ff8080;width:2rem;height:2rem;cursor:pointer;font-size:1rem">−</button>
        <button onclick="updateStock(${p.id},${p.stock},1)" style="background:rgba(127,255,170,0.1);border:1px solid rgba(127,255,170,0.3);color:#cccccc;width:2rem;height:2rem;cursor:pointer;font-size:1rem">+</button>
        <button onclick="deleteProduct(${p.id})" style="background:none;border:1px solid rgba(255,80,80,0.3);color:#ff8080;padding:.3rem .5rem;cursor:pointer;font-size:.7rem">🗑</button>
      </div>
    </div>
  `).join('');
}

async function updateStock(id, current, delta) {
  const newStock = Math.max(0, current + delta);
  await db.from('products').update({ stock: newStock }).eq('id', id);
  loadAdminProducts();
}
window.updateStock = updateStock;

async function deleteProduct(id) {
  if (!confirm('Supprimer ce produit?')) return;
  await db.from('products').delete().eq('id', id);
  loadAdminProducts();
}
window.deleteProduct = deleteProduct;

document.getElementById('btn-add-product').addEventListener('click', async () => {
  const name = document.getElementById('prod-name').value.trim();
  const price = parseInt(document.getElementById('prod-price').value);
  const stock = parseInt(document.getElementById('prod-stock').value) || 0;
  const desc = document.getElementById('prod-desc').value.trim();
  const img = document.getElementById('prod-img').value.trim();
  if (!name || !price) { showToast('Nom et prix obligatoires ⚠️', 'error'); return; }
  const { error } = await db.from('products').insert({ name, price, stock, description: desc || null, image_url: img || null });
  if (error) { showToast('Erreur!', 'error'); return; }
  showToast('Produit ajouté ✓', 'success');
  document.getElementById('prod-name').value = '';
  document.getElementById('prod-price').value = '';
  document.getElementById('prod-stock').value = '';
  document.getElementById('prod-desc').value = '';
  document.getElementById('prod-img').value = '';
  loadAdminProducts();
  loadProducts();
});

