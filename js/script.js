'use strict';
const KEY = 'shopwise-v1';
const CATS = ['Grocery','Fruits','Vegetables','Dairy','Snacks','Beverages','Personal Care','Household','Others'];
const $ = s => document.querySelector(s);
const money = paise => new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR', minimumFractionDigits:2}).format(paise / 100);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kgText = g => +(g / 1000).toFixed(3) + ' kg';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const form = $('#form'), f = form.elements;
let state, editId = null, lastDeleted = null, toastTimer;

const blank = () => ({items:[], recent:[], budget:0, discType:'pct', discVal:0});
const valid = p => p && typeof p.name === 'string' && ['fixed','weight'].includes(p.type) &&
  Number.isFinite(p.price) && p.price >= 0 && Number.isFinite(p.amount) && p.amount > 0;

function loadFromLocalStorage() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY)) || {};
    state = {...blank(), ...d};
    state.items = (Array.isArray(d.items) ? d.items : []).filter(valid);
    state.recent = (Array.isArray(d.recent) ? d.recent : []).filter(valid);
  } catch { state = blank(); }
}
function saveToLocalStorage() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch { toast('Could not save. Browser storage is full or blocked.'); }
}

/* price = paise per unit or per kg; amount = units, or grams for weight items */
function calculateProductTotal(p) {
  return p.type === 'weight'
    ? Math.round(p.price * p.amount / 1000)
    : Math.round(p.price * Math.round(p.amount * 1000) / 1000);
}
function calculateTotalWeight() {
  return state.items.reduce((g, p) => g + (p.type === 'weight' ? p.amount : 0), 0);
}
function calculateShoppingTotal() {
  let fixed = 0, weight = 0, units = 0;
  for (const p of state.items) {
    const t = calculateProductTotal(p);
    if (p.type === 'weight') weight += t; else { fixed += t; units += p.amount; }
  }
  const sub = fixed + weight, v = Math.max(0, Number(state.discVal) || 0);
  const disc = Math.min(sub, Math.round(state.discType === 'pct' ? sub * Math.min(v, 100) / 100 : v * 100));
  return {fixed, weight, sub, disc, final: sub - disc, units: +units.toFixed(3), grams: calculateTotalWeight()};
}
const qtyText = p => p.type === 'weight' ? kgText(p.amount) : p.amount + ' unit(s)';
const rateText = p => money(p.price) + (p.type === 'weight' ? '/kg' : '');

function updateDashboard() {
  const t = calculateShoppingTotal(), n = state.items.length;
  $('#heroTotal').textContent = $('#stickyTotal').textContent = money(t.final);
  $('#status').textContent = n ? `${state.items.filter(p => p.done).length}/${n} purchased` : 'New session';
  $('#stats').innerHTML = [['Total Bill', money(t.final)], ['Total Products', n], ['Total Items/Units', t.units], ['Total Weight', kgText(t.grams)]]
    .map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('');
  $('#summary').innerHTML = [['Unique products', n], ['Packets/units', t.units], ['Total weight', kgText(t.grams)],
    ['Fixed-price subtotal', money(t.fixed)], ['Weight-based subtotal', money(t.weight)], ['Subtotal', money(t.sub)],
    ['Discount', '− ' + money(t.disc)], ['Final bill', money(t.final)]]
    .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  const b = Math.round((Number(state.budget) || 0) * 100), used = b ? t.final / b : 0, bar = $('#budgetBar');
  bar.style.width = Math.min(used * 100, 100) + '%';
  bar.className = used > 1 ? 'over' : used >= .8 ? 'near' : '';
  $('#budgetText').className = used > 1 ? 'over-text' : '';
  $('#budgetText').textContent = !b ? 'Set a budget to track what is left.' :
    `Spent ${money(t.final)}. ` + (used > 1 ? `Over budget by ${money(t.final - b)}` : `Remaining ${money(b - t.final)}`);
  const by = {};
  state.items.forEach(p => by[p.cat] = (by[p.cat] || 0) + calculateProductTotal(p));
  $('#cats').innerHTML = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([c, v]) =>
    `<div class="line"><span>${esc(c)}</span><b>${money(v)}</b></div><div class="bar"><i style="width:${t.sub ? v / t.sub * 100 : 0}%"></i></div>`).join('')
    || '<p class="muted">Nothing spent yet. Category totals are before discount.</p>';
}

function renderProductList() {
  const q = $('#search').value.trim().toLowerCase(), cat = $('#filter').value, sort = $('#sort').value;
  const rows = state.items.filter(p => p.name.toLowerCase().includes(q) && (!cat || p.cat === cat)).reverse();
  if (sort === 'az') rows.sort((a, b) => a.name.localeCompare(b.name));
  if (sort === 'low' || sort === 'high') rows.sort((a, b) => (calculateProductTotal(a) - calculateProductTotal(b)) * (sort === 'low' ? 1 : -1));
  $('#list').innerHTML = rows.map(p => `<li class="${p.done ? 'done' : ''}" data-id="${esc(p.id)}">
    <div class="line"><div><h3>${esc(p.name)}</h3><small>${esc([p.cat, p.type === 'weight' ? 'By weight' : 'Fixed price', p.desc, p.notes].filter(Boolean).join(', '))}</small>
    <div>${rateText(p)} × ${qtyText(p)}</div></div><b>${money(calculateProductTotal(p))}</b></div>
    <div class="acts"><label><input type="checkbox" ${p.done ? 'checked' : ''}> ${p.done ? 'Purchased' : 'Pending'}</label>
    <button class="sm" data-act="edit">Edit</button><button class="sm" data-act="dup">Duplicate</button><button class="sm" data-act="del">Delete</button></div></li>`).join('')
    || `<li class="empty"><span aria-hidden="true">🛒</span>${state.items.length ? 'No product matches your search or filter.' : 'Your cart is empty. Tap “Add Product” to begin.'}</li>`;
}
function renderQuick() {
  const chips = (list, act) => `<div class="chips">${list.map(([r, i]) => `<button class="sm" data-act="${act}" data-i="${i}">${esc(r.name)}, ${money(calculateProductTotal(r))}</button>`).join('')}</div>`;
  const all = state.recent.map((r, i) => [r, i]);
  const frequent = all.filter(([r]) => r.count > 1).sort((a, b) => b[0].count - a[0].count).slice(0, 6);
  $('#quickBox').hidden = !all.length;
  $('#quickBox').innerHTML = (frequent.length ? '<h2>Quick add (one tap)</h2>' + chips(frequent, 'quick') : '') +
    '<h2>Recent products (tap to change and add)</h2>' + chips(all.slice(0, 8), 'recent');
}
function refresh() { saveToLocalStorage(); updateDashboard(); renderProductList(); renderQuick(); }

function toast(msg, undo) {
  const t = $('#toast');
  t.textContent = msg;
  if (undo) t.insertAdjacentHTML('beforeend', '<button class="sm" data-act="undo">Undo</button>');
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), undo ? 8000 : 2500);
}

/* form */
function readForm() {
  const type = f.type.value, price = Math.round(Number(f.price.value) * 100);
  let amount, bad = false;
  if (type === 'fixed') amount = Math.round(Number(f.qty.value) * 1000) / 1000;
  else if (f.wmode.value === 'dec') amount = Math.round(Number(f.dec.value) * 1000);
  else { const kg = Number(f.kg.value), g = Number(f.g.value); bad = kg < 0 || g < 0; amount = Math.round(kg * 1000 + g); }
  return {name: f.name.value.trim(), desc: f.desc.value.trim(), notes: f.notes.value.trim(), cat: f.cat.value, type, price, amount, bad};
}
function syncForm() {
  const w = f.type.value === 'weight', dec = f.wmode.value === 'dec';
  form.querySelectorAll('.f').forEach(e => e.hidden = w);
  form.querySelectorAll('.w').forEach(e => e.hidden = !w || (e.classList.contains('split') && dec) || (e.classList.contains('dec') && !dec));
  $('#priceLabel').textContent = w ? 'Price per kg (₹) *' : 'Price per unit (₹) *';
  const p = readForm();
  $('#calc').textContent = money(p.price >= 0 && p.amount > 0 ? calculateProductTotal(p) : 0);
}
function openForm(p, id = null) {
  form.reset(); editId = id; $('#error').textContent = '';
  if (p) {
    for (const k of ['name','desc','notes','cat','type']) f[k].value = p[k] || (k === 'cat' ? 'Grocery' : '');
    f.price.value = p.price / 100;
    if (p.type === 'weight') { f.kg.value = Math.floor(p.amount / 1000); f.g.value = p.amount % 1000; f.dec.value = p.amount / 1000; }
    else f.qty.value = p.amount;
  }
  $('#formTitle').textContent = id ? 'Edit Product' : 'Add Product';
  $('#save').textContent = id ? 'Save changes' : 'Add Product';
  syncForm(); $('#formBox').showModal();
}
function remember(p) {
  const same = r => r.name.toLowerCase() === p.name.toLowerCase() && r.type === p.type;
  const old = state.recent.find(same);
  const {id, done, ...data} = p;
  state.recent = [{...data, count: (old?.count || 0) + 1}, ...state.recent.filter(r => !same(r))].slice(0, 30);
}
function addProduct(data) {
  const {bad, count, ...p} = data;
  state.items.push({...p, id: uid(), done: false});
  remember(p); refresh(); toast(`Added ${p.name}`);
}
function editProduct(id, data) {
  const {bad, ...p} = data, item = state.items.find(x => x.id === id);
  if (item) { Object.assign(item, p); refresh(); toast('Product updated'); }
}
function deleteProduct(id) {
  const i = state.items.findIndex(x => x.id === id);
  if (i < 0 || !confirm(`Delete ${state.items[i].name}?`)) return;
  lastDeleted = {item: state.items.splice(i, 1)[0], i};
  refresh(); toast('Product deleted', true);
}

function generateReceipt() {
  if (!state.items.length) return toast('Add a product first.');
  const t = calculateShoppingTotal();
  const html = `<div class="center"><h2>ShopWise</h2><small>${new Date().toLocaleString('en-IN')}</small></div>
  <table><tr><th>Product</th><th>Qty</th><th>Rate</th><th>Amount</th></tr>${state.items.map(p =>
    `<tr><td>${esc(p.name)}</td><td>${qtyText(p)}</td><td>${rateText(p)}</td><td>${money(calculateProductTotal(p))}</td></tr>`).join('')}</table>
  <dl><dt>Subtotal</dt><dd>${money(t.sub)}</dd><dt>Discount</dt><dd>− ${money(t.disc)}</dd><dt><b>Grand Total</b></dt><dd>${money(t.final)}</dd></dl>
  <p class="center">Thank you for shopping smart.</p>`;
  $('#receipt').innerHTML = $('#printArea').innerHTML = html;
  $('#receiptBox').showModal();
}
function exportCSV() {
  if (!state.items.length) return toast('Add a product first.');
  const cell = v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const t = calculateShoppingTotal();
  const rows = [['Name','Description','Notes','Category','Type','Rate (INR)','Quantity','Unit','Amount (INR)','Status'],
    ...state.items.map(p => [p.name, p.desc, p.notes, p.cat, p.type, p.price / 100, p.type === 'weight' ? p.amount / 1000 : p.amount,
      p.type === 'weight' ? 'kg' : 'unit', (calculateProductTotal(p) / 100).toFixed(2), p.done ? 'Purchased' : 'Pending']),
    ['Subtotal', (t.sub / 100).toFixed(2)], ['Discount', (t.disc / 100).toFixed(2)], ['Grand Total', (t.final / 100).toFixed(2)]];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(v => cell(v ?? '')).join(',')).join('\r\n')], {type:'text/csv'}));
  a.download = 'shopwise-list.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* events (delegated) */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const id = el.closest('li')?.dataset.id, item = state.items.find(p => p.id === id), r = state.recent[el.dataset.i];
  const acts = {
    new: () => openForm(),
    close: () => el.closest('dialog').close(),
    edit: () => openForm(item, id),
    dup: () => openForm(item),
    del: () => deleteProduct(id),
    quick: () => addProduct({...r}),
    recent: () => openForm(r),
    undo: () => {
      if (!lastDeleted) return;
      state.items.splice(lastDeleted.i, 0, lastDeleted.item);
      lastDeleted = null; refresh(); toast('Product restored');
    },
    receipt: generateReceipt,
    print: () => window.print(),
    csv: exportCSV,
    reset: () => {
      if (!confirm('Start new shopping? The current list and discount will be removed.')) return;
      state.items = []; state.discVal = 0; $('#discVal').value = ''; lastDeleted = null; refresh();
    },
    clear: () => {
      if (!confirm('Clear ALL data, including budget and recent products? This cannot be undone.')) return;
      state = blank(); lastDeleted = null; fillSettings(); refresh(); toast('All data cleared');
    }
  };
  acts[el.dataset.act]?.();
});
$('#list').addEventListener('change', e => {
  const item = state.items.find(p => p.id === e.target.closest('li')?.dataset.id);
  if (item) { item.done = e.target.checked; refresh(); }
});
form.addEventListener('input', syncForm);
form.addEventListener('change', e => {
  if (e.target.name === 'wmode') { // carry the weight across input methods
    if (f.wmode.value === 'dec') f.dec.value = (Number(f.kg.value) * 1000 + Number(f.g.value)) / 1000 || '';
    else { const g = Math.round(Number(f.dec.value) * 1000); f.kg.value = Math.floor(g / 1000) || ''; f.g.value = g % 1000 || ''; }
  }
  syncForm();
});
form.addEventListener('submit', e => {
  e.preventDefault();
  const p = readForm();
  const error = !p.name ? 'Enter the product name.'
    : f.price.value === '' || !(p.price >= 0) ? 'Enter a price of 0 or more.'
    : p.bad || !(p.amount > 0) ? (p.type === 'weight' ? 'Enter a weight of at least 1 gram.' : 'Enter a quantity above 0 (minimum 0.001).') : '';
  if (error) return $('#error').textContent = error;
  editId ? editProduct(editId, p) : addProduct(p);
  $('#formBox').close();
});
$('#search').addEventListener('input', renderProductList);
['#filter','#sort'].forEach(s => $(s).addEventListener('change', renderProductList));
['budget','discVal','discType'].forEach(k => $('#' + k).addEventListener('input', e => {
  state[k] = k === 'discType' ? e.target.value : Math.max(0, Number(e.target.value) || 0);
  saveToLocalStorage(); updateDashboard();
}));
function fillSettings() {
  $('#budget').value = state.budget || '';
  $('#discVal').value = state.discVal || '';
  $('#discType').value = state.discType;
}

const options = CATS.map(c => `<option>${c}</option>`).join('');
$('#cat').innerHTML = options;
$('#filter').innerHTML = '<option value="">All categories</option>' + options;
$('#date').textContent = new Date().toLocaleDateString('en-IN', {weekday:'short', day:'numeric', month:'short', year:'numeric'});
loadFromLocalStorage();
fillSettings();
refresh();
