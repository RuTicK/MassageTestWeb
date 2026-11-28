const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { pending: 'รอยืนยัน', confirmed: 'ยืนยันแล้ว', completed: 'ให้บริการแล้ว', cancelled: 'ยกเลิก' };
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
let key = sessionStorage.getItem('adminKey') || '';
let customers = [];

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', 'x-admin-key': key, ...(opts.headers || {}) } });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { logout(); throw new Error(data.error); }
  if (!res.ok) throw new Error(data.error || 'เกิดข้อผิดพลาด');
  return data;
}

function logout() { key = ''; sessionStorage.removeItem('adminKey'); $('#app').hidden = true; $('#login').hidden = false; $('#logoutBtn').hidden = true; }

async function showApp() {
  await loadBookings();
  $('#login').hidden = true; $('#app').hidden = false; $('#logoutBtn').hidden = false;
}

$('#login').addEventListener('submit', async (e) => {
  e.preventDefault();
  key = $('#pw').value;
  try { await showApp(); sessionStorage.setItem('adminKey', key); $('#loginErr').textContent = ''; }
  catch (err) { $('#loginErr').textContent = err.message || 'รหัสผ่านไม่ถูกต้อง'; }
});
$('#logoutBtn').onclick = logout;

$('#from').value = today;
$('#to').value = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
$('#reload').onclick = () => loadBookings();

async function loadBookings() {
  const rows = await api(`/api/admin/bookings?from=${$('#from').value}&to=${$('#to').value}`);
  const active = rows.filter((r) => r.status !== 'cancelled');
  const count = (s) => rows.filter((r) => r.status === s).length;
  $('#stats').innerHTML = `
    <div class="stat">การจองทั้งหมด<b>${rows.length}</b></div>
    <div class="stat">รอยืนยัน<b>${count('pending')}</b></div>
    <div class="stat">วันนี้<b>${active.filter((r) => r.date === today).length}</b></div>
    <div class="stat">ยอดคาดการณ์<b>฿${active.reduce((a, r) => a + r.price, 0).toLocaleString('th-TH')}</b></div>`;
  $('#bookingRows').innerHTML = rows.length ? rows.map((r) => `
    <tr>
      <td>${r.id}</td>
      <td>${new Date(r.date + 'T00:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', weekday: 'short' })}</td>
      <td>${r.time}–${r.end_time}</td>
      <td>${esc(r.service)}</td>
      <td>${esc(r.name)}</td>
      <td><a href="tel:${esc(r.phone)}">${esc(r.phone)}</a></td>
      <td>${esc(r.line_id || '-')}</td>
      <td class="note">${esc(r.note || '')}</td>
      <td><select class="status s-${r.status}" data-id="${r.id}">
        ${Object.entries(STATUS).map(([v, t]) => `<option value="${v}" ${v === r.status ? 'selected' : ''}>${t}</option>`).join('')}
      </select></td>
    </tr>`).join('') : '<tr><td colspan="9" class="empty">ไม่มีการจองในช่วงนี้</td></tr>';
}

document.addEventListener('change', async (e) => {
  if (!e.target.matches('select.status')) return;
  const sel = e.target;
  try {
    await api('/api/admin/bookings', { method: 'PATCH', body: JSON.stringify({ id: sel.dataset.id, status: sel.value }) });
    sel.className = `status s-${sel.value}`;
    loadBookings();
  } catch (err) { alert(err.message); }
});

async function loadCustomers() {
  customers = await api('/api/admin/customers');
  renderCustomers();
}
function renderCustomers() {
  const q = $('#q').value.trim().toLowerCase();
  const list = customers.filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.includes(q));
  $('#customerRows').innerHTML = list.length ? list.map((c) => `
    <tr><td>${c.id}</td><td>${esc(c.name)}</td><td><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a></td>
    <td>${esc(c.email || '-')}</td><td>${esc(c.line_id || '-')}</td><td>${c.visits}</td>
    <td>${c.last_visit ? new Date(c.last_visit + 'T00:00:00').toLocaleDateString('th-TH') : '-'}</td>
    <td>${new Date(c.created_at).toLocaleDateString('th-TH')}</td></tr>`).join('')
    : '<tr><td colspan="8" class="empty">ไม่พบข้อมูลลูกค้า</td></tr>';
}
$('#q').addEventListener('input', renderCustomers);

document.querySelectorAll('.tab').forEach((t) => t.onclick = () => {
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
  const isB = t.dataset.tab === 'bookings';
  $('#bookingsView').hidden = !isB; $('#customersView').hidden = isB;
  (isB ? loadBookings() : loadCustomers()).catch((err) => alert(err.message));
});

if (key) showApp().catch(() => logout());
