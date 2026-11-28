/* ===== ศาลาสุข — ระบบหลังร้าน ===== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const baht = (n) => '฿' + Number(n || 0).toLocaleString('th-TH');
const SRC = { web: '🌐 เว็บ', line: '💬 LINE', admin: '🏠 หน้าร้าน' };
const STATUS = { pending: 'รอยืนยัน', confirmed: 'ยืนยันแล้ว', completed: 'ให้บริการแล้ว', cancelled: 'ยกเลิก' };
const bkkDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(d);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const thDate = (iso, opt = { day: 'numeric', month: 'short', year: '2-digit' }) => new Date(iso + 'T00:00:00').toLocaleDateString('th-TH', opt);
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const pad = (n) => String(n).padStart(2, '0');

let key = sessionStorage.getItem('adminKey') || '';
let view = 'dashboard';
let services = [];
let customers = [];
let bookingsCache = [];
const today = () => bkkDate();

/* ---------- API ---------- */
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-admin-key': key },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { logout(); throw Object.assign(new Error(data.error || 'กรุณาเข้าสู่ระบบ'), { status: 401 }); }
  if (!res.ok) throw Object.assign(new Error(data.error || 'เกิดข้อผิดพลาด'), { status: res.status });
  return data;
}

function toast(msg, error = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (error ? ' error' : '');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.className = 'toast'), 2600);
}

/* ---------- Auth ---------- */
function logout() {
  key = ''; sessionStorage.removeItem('adminKey');
  $('#app').hidden = true; $('#login').hidden = false; $('#pw').value = '';
}
$('#login').addEventListener('submit', async (e) => {
  e.preventDefault();
  key = $('#pw').value;
  try {
    await api('/api/admin/stats');
    sessionStorage.setItem('adminKey', key);
    $('#loginErr').textContent = '';
    start();
  } catch (err) { key = ''; $('#loginErr').textContent = err.message; }
});
$('#logoutBtn').onclick = logout;

async function start() {
  $('#login').hidden = true; $('#app').hidden = false;
  await loadServices().catch(() => {});
  show(location.hash.slice(1) || 'dashboard');
}

/* ---------- Navigation ---------- */
const TITLES = { dashboard: 'ภาพรวม', schedule: 'ตารางคิว', bookings: 'การจองทั้งหมด', customers: 'ข้อมูลลูกค้า', services: 'บริการและราคา' };
function show(v) {
  if (!TITLES[v]) v = 'dashboard';
  view = v;
  history.replaceState(null, '', '#' + v);
  $$('.menu button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  $$('.view').forEach((s) => (s.hidden = s.id !== 'view-' + v));
  $('#viewTitle').textContent = TITLES[v];
  refresh();
}
$$('.menu button').forEach((b) => (b.onclick = () => show(b.dataset.view)));

function refresh() {
  const fn = { dashboard: loadDashboard, schedule: loadSchedule, bookings: loadBookings, customers: loadCustomers, services: renderServicesView }[view];
  return fn().catch((e) => e.status !== 401 && toast(e.message, true));
}

setInterval(() => {
  $('#clock').textContent = new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}, 1000);

/* ---------- Dashboard ---------- */
async function loadDashboard() {
  const s = await api('/api/admin/stats');
  const badge = $('#pendingBadge');
  badge.hidden = !s.pending; badge.textContent = s.pending;
  const cards = [
    ['คิววันนี้', s.today, `ยอดคาดการณ์ ${baht(s.today_revenue)}`, '◷', true],
    ['รอยืนยัน', s.pending, 'ต้องติดต่อลูกค้า', '!'],
    ['คิวล่วงหน้า', s.upcoming, 'หลังจากวันนี้', '➜'],
    ['รายได้เดือนนี้', baht(s.month_revenue), 'เฉพาะที่ให้บริการแล้ว', '฿'],
    ['ลูกค้าทั้งหมด', s.customers, `ใหม่เดือนนี้ ${s.new_customers} คน`, '☺'],
  ];
  $('#stats').innerHTML = cards.map(([l, v, sub, icon, hl], i) => `
    <div class="stat ${hl ? 'hl' : ''}" data-icon="${icon}" style="animation-delay:${i * 0.06}s">
      <span>${l}</span><b>${v}</b><small>${sub}</small></div>`).join('');

  const max = Math.max(1, ...s.week.map((d) => d.bookings));
  $('#weekChart').innerHTML = s.week.map((d, i) => `
    <div class="bar ${d.date === s.todayDate ? 'today' : ''}" title="${baht(d.revenue)}">
      <b>${d.bookings}</b>
      <div style="height:${(d.bookings / max) * 75}%;animation-delay:${i * 0.06}s"></div>
      <span>${d.date === s.todayDate ? 'วันนี้' : thDate(d.date, { weekday: 'short', day: 'numeric' })}</span>
    </div>`).join('');

  const topMax = Math.max(1, ...s.top.map((t) => t.n));
  $('#topServices').innerHTML = s.top.length ? s.top.map((t, i) => `
    <div class="top-item"><span>${esc(t.name)}</span><b>${t.n}</b>
      <div class="track"><i style="width:${(t.n / topMax) * 100}%;animation-delay:${i * 0.08}s"></i></div></div>`).join('')
    : '<p class="empty">ยังไม่มีข้อมูล</p>';

  $('#nextList').innerHTML = s.next.length ? s.next.map((b) => `
    <div class="next-item">
      <div class="when">${b.time}<small>${b.date === s.todayDate ? 'วันนี้' : thDate(b.date, { weekday: 'short', day: 'numeric', month: 'short' })}</small></div>
      <div><b>${esc(b.name)}</b> · <a href="tel:${esc(b.phone)}">${esc(b.phone)}</a><br><span class="muted">${esc(b.service)}</span></div>
      <div class="actions">
        ${b.status === 'pending' ? `<button class="btn btn-gold btn-sm" data-quick="${b.id}" data-st="confirmed">✓ ยืนยัน</button>` : '<span class="badge st-confirmed">ยืนยันแล้ว</span>'}
        <button class="btn btn-ghost btn-sm" data-edit="${b.id}">แก้ไข</button>
      </div>
    </div>`).join('') : '<p class="empty">ไม่มีคิวที่ต้องดูแล 🎉</p>';
}

/* ---------- Schedule (timeline) ---------- */
$('#schedDate').value = today();
$('#schedDate').onchange = loadSchedule;
$('#prevDay').onclick = () => { $('#schedDate').value = addDays($('#schedDate').value, -1); loadSchedule(); };
$('#nextDay').onclick = () => { $('#schedDate').value = addDays($('#schedDate').value, 1); loadSchedule(); };
$('#todayBtn').onclick = () => { $('#schedDate').value = today(); loadSchedule(); };

const HOUR_PX = 64;
async function loadSchedule() {
  const date = $('#schedDate').value || today();
  const rows = (await api(`/api/admin/bookings?from=${date}&to=${date}`)).filter((b) => b.status !== 'cancelled');
  bookingsCache = rows;
  const open = 10 * 60, close = 22 * 60;
  const startH = Math.floor(Math.min(open, ...rows.map((r) => toMin(r.time))) / 60);
  const endH = Math.ceil(Math.max(close, ...rows.map((r) => toMin(r.end_time))) / 60);

  // จัดเลน
  const lanes = [];
  rows.forEach((r) => {
    const s = toMin(r.time);
    let lane = lanes.findIndex((end) => end <= s);
    if (lane === -1) { lane = lanes.length; lanes.push(0); }
    lanes[lane] = toMin(r.end_time);
    r.lane = lane;
  });
  const laneCount = Math.max(3, lanes.length);
  const y = (min) => ((min - startH * 60) / 60) * HOUR_PX;

  let html = '';
  for (let h = startH; h < endH; h++) html += `<div class="tl-hour">${pad(h)}:00</div>`;
  html += `<div class="tl-lanes" style="grid-template-columns:repeat(${laneCount},1fr)">`;
  for (let l = 0; l < laneCount; l++) {
    html += '<div class="tl-lane">';
    rows.filter((r) => r.lane === l).forEach((r, i) => {
      const top = y(toMin(r.time)), h = y(toMin(r.end_time)) - top;
      html += `<div class="tl-block st-${r.status}" data-edit="${r.id}" style="top:${top + 2}px;height:${h - 4}px;animation-delay:${i * 0.05}s">
        <b>${r.time}–${r.end_time} ${esc(r.name)}</b>${esc(r.service)}${r.note ? `<br><i>“${esc(r.note)}”</i>` : ''}</div>`;
    });
    html += '</div>';
  }
  html += '</div>';
  if (date === today()) {
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Bangkok' }));
    const m = now.getHours() * 60 + now.getMinutes();
    if (m >= startH * 60 && m <= endH * 60) html += `<div class="tl-now" style="top:${y(m)}px"></div>`;
  }
  $('#timeline').innerHTML = html;
  $('#timeline').ondblclick = (e) => {
    if (e.target.closest('.tl-block')) return;
    const r = $('#timeline').getBoundingClientRect();
    const min = startH * 60 + Math.floor(((e.clientY - r.top) / HOUR_PX) * 60 / 30) * 30;
    bookingForm({ date, time: `${pad(Math.floor(min / 60))}:${pad(min % 60)}` });
  };
}

/* ---------- Bookings table ---------- */
$('#bFrom').value = today();
$('#bTo').value = addDays(today(), 30);
['#bFrom', '#bTo', '#bStatus'].forEach((s) => ($(s).onchange = loadBookings));
$('#bQuery').oninput = () => { clearTimeout(loadBookings.t); loadBookings.t = setTimeout(loadBookings, 300); };

async function loadBookings() {
  const p = new URLSearchParams({ from: $('#bFrom').value, to: $('#bTo').value, status: $('#bStatus').value, q: $('#bQuery').value.trim() });
  const rows = await api('/api/admin/bookings?' + p);
  bookingsCache = rows;
  $('#bookingRows').innerHTML = rows.length ? rows.map((r) => `
    <tr class="${r.status}">
      <td>${r.id}</td>
      <td>${thDate(r.date, { weekday: 'short', day: 'numeric', month: 'short', year: '2-digit' })}</td>
      <td>${r.time}–${r.end_time}</td>
      <td>${esc(r.service)}</td>
      <td><a href="#" data-customer="${r.customer_id}">${esc(r.name)}</a>${r.has_line ? ' <span class="line-badge">LINE</span>' : ''} <span class="src" title="จองผ่าน">${SRC[r.source] || ''}</span></td>
      <td><a href="tel:${esc(r.phone)}">${esc(r.phone)}</a></td>
      <td class="num">${baht(r.price)}</td>
      <td><select class="status s-${r.status}" data-id="${r.id}">
        ${Object.entries(STATUS).map(([v, t]) => `<option value="${v}" ${v === r.status ? 'selected' : ''}>${t}</option>`).join('')}
      </select></td>
      <td><div class="actions"><button class="btn btn-ghost btn-sm" data-edit="${r.id}">แก้ไข</button></div></td>
    </tr>`).join('') : '<tr><td colspan="9" class="empty">ไม่พบการจอง</td></tr>';
}

$('#bExport').onclick = () => downloadCsv(`bookings-${$('#bFrom').value}_${$('#bTo').value}.csv`,
  ['เลขที่', 'วันที่', 'เวลาเริ่ม', 'เวลาสิ้นสุด', 'บริการ', 'ราคา', 'ลูกค้า', 'โทร', 'LINE', 'อีเมล', 'สถานะ', 'หมายเหตุ'],
  bookingsCache.map((r) => [r.id, r.date, r.time, r.end_time, r.service, r.price, r.name, r.phone, r.line_id, r.email, STATUS[r.status], r.note]));

/* ---------- Customers ---------- */
async function loadCustomers() {
  customers = await api('/api/admin/customers');
  renderCustomers();
}
function renderCustomers() {
  const q = $('#cQuery').value.trim().toLowerCase();
  const list = customers.filter((c) => !q || [c.name, c.phone, c.line_id, c.email].some((v) => (v || '').toLowerCase().includes(q)));
  $('#cCount').textContent = `${list.length} คน`;
  $('#customerRows').innerHTML = list.length ? list.map((c) => `
    <tr class="clickable" data-customer="${c.id}">
      <td><b>${esc(c.name)}</b>${c.has_line ? ' <span class="line-badge" title="' + esc(c.line_display_name || '') + '">LINE</span>' : ''}${c.notes ? ' <span title="' + esc(c.notes) + '">📝</span>' : ''}</td>
      <td>${esc(c.phone)}</td><td>${esc(c.line_id || '-')}</td><td>${esc(c.email || '-')}</td>
      <td class="num">${c.visits} ครั้ง</td><td class="num">${baht(c.spent)}</td>
      <td>${c.last_visit ? thDate(c.last_visit) : '-'}</td>
      <td><div class="actions"><button class="btn btn-ghost btn-sm" data-book-for="${c.id}">+ จอง</button></div></td>
    </tr>`).join('') : '<tr><td colspan="8" class="empty">ไม่พบข้อมูลลูกค้า</td></tr>';
}
$('#cQuery').oninput = renderCustomers;
$('#cExport').onclick = () => downloadCsv(`customers-${today()}.csv`,
  ['รหัส', 'ชื่อ', 'โทร', 'LINE', 'อีเมล', 'จำนวนครั้ง', 'ยอดใช้จ่าย', 'มาล่าสุด', 'ลงทะเบียน', 'บันทึก'],
  customers.map((c) => [c.id, c.name, c.phone, c.line_id, c.email, c.visits, c.spent, c.last_visit, c.created_at?.slice(0, 10), c.notes]));

async function customerModal(id) {
  const c = await api('/api/admin/customers?id=' + id);
  openModal(`ลูกค้า: ${esc(c.name)}${c.has_line ? ' <span class="line-badge">LINE · ' + esc(c.line_display_name || '') + '</span>' : ''}`, `
    <form class="form" id="custForm">
      <label>ชื่อ-นามสกุล<input name="name" value="${esc(c.name)}" required></label>
      <label>เบอร์โทร<input name="phone" value="${esc(c.phone)}" required></label>
      <label>LINE ID<input name="lineId" value="${esc(c.line_id || '')}"></label>
      <label>อีเมล<input name="email" type="email" value="${esc(c.email || '')}"></label>
      <label class="full">บันทึกเกี่ยวกับลูกค้า (เช่น แพ้น้ำมัน ชอบนวดหนัก)<textarea name="notes" rows="2">${esc(c.notes || '')}</textarea></label>
      <div class="actions">
        <button type="button" class="btn btn-ghost left" data-book-for="${c.id}">+ จองให้ลูกค้าคนนี้</button>
        <button class="btn btn-gold">บันทึก</button>
      </div>
    </form>
    <div class="history"><h4>ประวัติการใช้บริการ (${c.bookings.length})</h4>
      ${c.bookings.length ? `<table><thead><tr><th>วันที่</th><th>เวลา</th><th>บริการ</th><th>ราคา</th><th>สถานะ</th></tr></thead><tbody>
        ${c.bookings.map((b) => `<tr class="clickable ${b.status}" data-edit="${b.id}"><td>${thDate(b.date)}</td><td>${b.time}</td><td>${esc(b.service)}</td><td>${baht(b.price)}</td><td><span class="badge st-${b.status}">${STATUS[b.status]}</span> <span class="src">${SRC[b.source] || ''}</span></td></tr>`).join('')}
      </tbody></table>` : '<p class="muted">ยังไม่มีประวัติ</p>'}
    </div>`);
  $('#custForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/customers', { method: 'PATCH', body: { id: c.id, ...formData(e.target) } });
      toast('บันทึกข้อมูลลูกค้าแล้ว'); closeModal(); refresh();
    } catch (err) { toast(err.message, true); }
  };
}

/* ---------- Services ---------- */
async function loadServices() { services = await api('/api/admin/services'); }
async function renderServicesView() {
  await loadServices();
  $('#serviceList').innerHTML = services.map((s, i) => `
    <div class="svc ${s.active ? '' : 'off'}" style="animation-delay:${i * 0.05}s">
      ${s.image ? `<img src="${esc(s.image)}" alt="" loading="lazy">` : '<img alt="">'}
      <div class="svc-body">
        <h4>${esc(s.name)}</h4>
        <p>${esc(s.description || '')}</p>
        <div class="svc-meta"><span>⏱ ${s.duration_min} นาที</span><span>${baht(s.price)}</span></div>
        <small class="muted">จองแล้ว ${s.bookings} ครั้ง</small>
      </div>
      <div class="svc-actions">
        <button class="btn btn-ghost btn-sm" data-svc="${s.id}">แก้ไข</button>
        <label class="switch"><input type="checkbox" data-svc-toggle="${s.id}" ${s.active ? 'checked' : ''}><i></i>${s.active ? 'เปิดขาย' : 'ปิดอยู่'}</label>
      </div>
    </div>`).join('');
}
const IMAGES = ['spa-thai-massage-person', 'spa-thai-massage', 'spa-oil-massage-person', 'spa-foot-massage-person', 'spa-foot-treatment', 'spa-aromatherapy', 'spa-hero'].map((n) => `/images/${n}.webp`);
function serviceForm(s = {}) {
  openModal(s.id ? 'แก้ไขบริการ' : 'เพิ่มบริการใหม่', `
    <form class="form" id="svcForm">
      <label class="full">ชื่อบริการ<input name="name" value="${esc(s.name || '')}" required></label>
      <label class="full">รายละเอียด<textarea name="description" rows="2">${esc(s.description || '')}</textarea></label>
      <label>ระยะเวลา (นาที)<input name="duration_min" type="number" min="15" step="15" value="${s.duration_min || 60}" required></label>
      <label>ราคา (บาท)<input name="price" type="number" min="0" step="10" value="${s.price ?? ''}" required></label>
      <label>รูปภาพ<select name="image">${IMAGES.map((u) => `<option ${u === s.image ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
      <label>ลำดับการแสดง<input name="sort_order" type="number" value="${s.sort_order ?? services.length + 1}"></label>
      <label class="check full"><input type="checkbox" name="active" ${s.active !== false ? 'checked' : ''}> เปิดให้ลูกค้าจองได้</label>
      <div class="actions">
        ${s.id ? '<button type="button" class="btn btn-danger left" id="svcDelete">ลบบริการ</button>' : ''}
        <button type="button" class="btn btn-ghost" data-close>ยกเลิก</button>
        <button class="btn btn-gold">บันทึก</button>
      </div>
    </form>`);
  $('#svcForm').onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    const body = { ...d, id: s.id, duration_min: Number(d.duration_min), price: Number(d.price), sort_order: Number(d.sort_order), active: e.target.active.checked };
    try {
      await api('/api/admin/services', { method: s.id ? 'PATCH' : 'POST', body });
      toast('บันทึกบริการแล้ว'); closeModal(); renderServicesView();
    } catch (err) { toast(err.message, true); }
  };
  $('#svcDelete')?.addEventListener('click', async () => {
    if (!confirm(`ลบบริการ "${s.name}" ?`)) return;
    try { await api('/api/admin/services', { method: 'DELETE', body: { id: s.id } }); toast('ลบแล้ว'); closeModal(); renderServicesView(); }
    catch (err) { toast(err.message, true); }
  });
}
$('#newServiceBtn').onclick = () => serviceForm();

/* ---------- Booking form (เพิ่ม / แก้ไข) ---------- */
function timeOptions(selected) {
  let o = '';
  for (let m = 8 * 60; m <= 23 * 60; m += 15) {
    const t = `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
    o += `<option ${t === selected ? 'selected' : ''}>${t}</option>`;
  }
  return o;
}
async function bookingForm(b = {}) {
  if (!services.length) await loadServices();
  const editing = Boolean(b.id);
  const svcOpts = services.filter((s) => s.active || s.id === b.service_id)
    .map((s) => `<option value="${s.id}" ${s.id === b.service_id ? 'selected' : ''}>${esc(s.name)} · ${s.duration_min} นาที · ${baht(s.price)}</option>`).join('');
  openModal(editing ? `แก้ไขการจอง #${b.id}` : 'เพิ่มการจอง (หน้าร้าน / โทรจอง)', `
    <form class="form" id="bkForm">
      ${editing ? `<div class="full"><b>${esc(b.name)}</b> · <a href="tel:${esc(b.phone)}">${esc(b.phone)}</a>${b.line_id ? ' · LINE ' + esc(b.line_id) : ''}
        <a href="#" data-customer="${b.customer_id}" class="muted">(ดูข้อมูลลูกค้า)</a></div>` : `
      <label>เบอร์โทร<input name="phone" list="custList" value="${esc(b.phone || '')}" required placeholder="0812345678"></label>
      <label>ชื่อ-นามสกุล<input name="name" value="${esc(b.name || '')}" required></label>
      <label>LINE ID<input name="lineId" value="${esc(b.line_id || '')}"></label>
      <label>อีเมล<input name="email" type="email" value="${esc(b.email || '')}"></label>
      <p class="hint" id="custHint">พิมพ์เบอร์ลูกค้าเก่า ระบบจะเติมชื่อให้อัตโนมัติ</p>`}
      <label class="full">บริการ<select name="serviceId" required>${svcOpts}</select></label>
      <label>วันที่<input name="date" type="date" value="${b.date || today()}" required></label>
      <label>เวลาเริ่ม<select name="time">${timeOptions(b.time || '10:00')}</select></label>
      <label class="full">สถานะ<select name="status">${Object.entries(STATUS).filter(([v]) => editing || v !== 'cancelled')
        .map(([v, t]) => `<option value="${v}" ${v === (b.status || 'confirmed') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="full">หมายเหตุ<textarea name="note" rows="2">${esc(b.note || '')}</textarea></label>
      <label class="check full" id="forceRow" hidden><input type="checkbox" name="force"> รับเกินจำนวนหมอนวดที่ว่าง (ยืนยันว่ารับได้)</label>
      <div class="actions">
        ${editing ? '<button type="button" class="btn btn-danger left" id="bkDelete">ลบ</button>' : ''}
        <button type="button" class="btn btn-ghost" data-close>ยกเลิก</button>
        <button class="btn btn-gold">${editing ? 'บันทึก' : 'เพิ่มการจอง'}</button>
      </div>
    </form>
    <datalist id="custList"></datalist>`);

  const form = $('#bkForm');
  if (!editing) {
    if (!customers.length) customers = await api('/api/admin/customers').catch(() => []);
    $('#custList').innerHTML = customers.map((c) => `<option value="${esc(c.phone)}">${esc(c.name)}</option>`).join('');
    form.phone.addEventListener('input', () => {
      const c = customers.find((x) => x.phone === form.phone.value.replace(/[^0-9+]/g, ''));
      if (c) {
        form.name.value = c.name; form.lineId.value = c.line_id || ''; form.email.value = c.email || '';
        $('#custHint').textContent = `ลูกค้าเก่า · มาแล้ว ${c.visits} ครั้ง${c.notes ? ' · 📝 ' + c.notes : ''}`;
      }
    });
  }
  form.onsubmit = async (e) => {
    e.preventDefault();
    const d = formData(form);
    d.force = form.force.checked;
    const btn = form.querySelector('.btn-gold'); btn.disabled = true;
    try {
      if (editing) await api('/api/admin/bookings', { method: 'PATCH', body: { id: b.id, ...d } });
      else await api('/api/admin/bookings', { method: 'POST', body: d });
      toast(editing ? 'บันทึกการจองแล้ว' : 'เพิ่มการจองแล้ว'); closeModal(); customers = []; refresh();
    } catch (err) {
      toast(err.message, true);
      if (err.status === 409) $('#forceRow').hidden = false;
    } finally { btn.disabled = false; }
  };
  $('#bkDelete')?.addEventListener('click', async () => {
    if (!confirm(`ลบการจอง #${b.id} ถาวร? (ถ้าลูกค้ายกเลิก แนะนำให้เปลี่ยนสถานะเป็น "ยกเลิก" แทน)`)) return;
    try { await api('/api/admin/bookings', { method: 'DELETE', body: { id: b.id } }); toast('ลบการจองแล้ว'); closeModal(); refresh(); }
    catch (err) { toast(err.message, true); }
  });
}
$('#newBookingBtn').onclick = () => bookingForm(view === 'schedule' ? { date: $('#schedDate').value } : {});

async function editBooking(id) {
  let b = bookingsCache.find((x) => x.id === id);
  if (!b) b = (await api(`/api/admin/bookings?q=${id}`)).find((x) => x.id === id);
  if (b) bookingForm(b);
}

/* ---------- Global events ---------- */
document.addEventListener('click', async (e) => {
  const t = e.target;
  if (t.closest('[data-close]') || t === $('#modal')) return closeModal();
  const edit = t.closest('[data-edit]');
  if (edit) return editBooking(Number(edit.dataset.edit)).catch((err) => toast(err.message, true));
  const cust = t.closest('[data-customer]');
  if (cust && !t.closest('[data-book-for]')) { e.preventDefault(); return customerModal(cust.dataset.customer).catch((err) => toast(err.message, true)); }
  const bookFor = t.closest('[data-book-for]');
  if (bookFor) {
    if (!customers.length) customers = await api('/api/admin/customers');
    const c = customers.find((x) => x.id === Number(bookFor.dataset.bookFor));
    return bookingForm({ phone: c?.phone, name: c?.name, line_id: c?.line_id, email: c?.email });
  }
  const svc = t.closest('[data-svc]');
  if (svc) return serviceForm(services.find((s) => s.id === Number(svc.dataset.svc)));
  const quick = t.closest('[data-quick]');
  if (quick) {
    try { await api('/api/admin/bookings', { method: 'PATCH', body: { id: Number(quick.dataset.quick), status: quick.dataset.st } }); toast('ยืนยันการจองแล้ว'); refresh(); }
    catch (err) { toast(err.message, true); }
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.matches('select.status')) {
    try {
      await api('/api/admin/bookings', { method: 'PATCH', body: { id: Number(t.dataset.id), status: t.value } });
      t.className = `status s-${t.value}`;
      t.closest('tr').className = t.value;
      toast(`เปลี่ยนสถานะเป็น "${STATUS[t.value]}" แล้ว`);
    } catch (err) { toast(err.message, true); loadBookings(); }
  }
  if (t.matches('[data-svc-toggle]')) {
    try {
      await api('/api/admin/services', { method: 'PATCH', body: { id: Number(t.dataset.svcToggle), active: t.checked } });
      toast(t.checked ? 'เปิดขายบริการแล้ว' : 'ปิดบริการแล้ว'); renderServicesView();
    } catch (err) { toast(err.message, true); }
  }
});
document.addEventListener('keydown', (e) => e.key === 'Escape' && closeModal());

/* ---------- Helpers ---------- */
function openModal(title, html) {
  $('#modalTitle').innerHTML = title;
  $('#modalBody').innerHTML = html;
  $('#modal').hidden = false;
  setTimeout(() => $('#modalBody input:not([type=hidden]), #modalBody select')?.focus(), 50);
}
function closeModal() { $('#modal').hidden = true; }
function formData(form) {
  const d = Object.fromEntries(new FormData(form));
  delete d.force; delete d.active;
  return d;
}
function downloadCsv(name, head, rows) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '﻿' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), download: name });
  a.click(); URL.revokeObjectURL(a.href);
}

if (key) start().catch(logout);
