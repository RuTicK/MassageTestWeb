const $ = (s) => document.querySelector(s);
const thb = (n) => Number(n).toLocaleString('th-TH');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const thaiDate = (d) => new Date(d + 'T00:00:00').toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

$('#year').textContent = new Date().getFullYear();

// วันนี้ตามเวลาไทย
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
const maxDate = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);
$('#dateInput').min = today;
$('#dateInput').max = maxDate;
$('#dateInput').value = today;

let services = [];

async function loadServices() {
  try {
    const res = await fetch('/api/services');
    services = await res.json();
    if (!res.ok) throw new Error(services.error);
    $('#servicesGrid').innerHTML = services.map((s) => `
      <article class="service-card">
        <img src="${esc(s.image)}" alt="${esc(s.name)}" loading="lazy">
        <div class="service-body">
          <h3>${esc(s.name)}</h3>
          <p>${esc(s.description)}</p>
          <div class="service-meta">
            <span class="duration">⏱ ${s.duration_min} นาที</span>
            <span class="price">฿${thb(s.price)} <small>/ครั้ง</small></span>
          </div>
          <a href="#booking" class="btn btn-gold" data-book="${s.id}">จองบริการนี้</a>
        </div>
      </article>`).join('');
    $('#serviceSelect').innerHTML = '<option value="">-- เลือกบริการ --</option>' +
      services.map((s) => `<option value="${s.id}">${esc(s.name)} · ${s.duration_min} นาที · ฿${thb(s.price)}</option>`).join('');
  } catch (e) {
    $('#servicesGrid').innerHTML = '<p class="center">ไม่สามารถโหลดบริการได้ กรุณาลองใหม่ภายหลัง</p>';
  }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-book]');
  if (b) { $('#serviceSelect').value = b.dataset.book; loadSlots(); }
  const slot = e.target.closest('.slot');
  if (slot) {
    document.querySelectorAll('.slot').forEach((x) => x.classList.remove('active'));
    slot.classList.add('active');
    $('#timeInput').value = slot.dataset.time;
  }
});

async function loadSlots() {
  const serviceId = $('#serviceSelect').value;
  const date = $('#dateInput').value;
  $('#timeInput').value = '';
  if (!serviceId || !date) { $('#slots').innerHTML = '<p class="muted">กรุณาเลือกบริการและวันที่</p>'; return; }
  $('#slots').innerHTML = '<p class="muted">กำลังตรวจสอบคิวว่าง...</p>';
  try {
    const res = await fetch(`/api/availability?serviceId=${serviceId}&date=${date}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    $('#slots').innerHTML = data.slots.length
      ? data.slots.map((t) => `<button type="button" class="slot" data-time="${t}">${t}</button>`).join('')
      : '<p class="muted">วันนี้คิวเต็มหรือหมดเวลาจองแล้ว กรุณาเลือกวันอื่น</p>';
  } catch (e) {
    $('#slots').innerHTML = `<p class="form-error">${esc(e.message || 'เกิดข้อผิดพลาด')}</p>`;
  }
}
$('#serviceSelect').addEventListener('change', loadSlots);
$('#dateInput').addEventListener('change', loadSlots);

$('#bookingForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = Object.fromEntries(new FormData(form));
  const err = $('#formError');
  err.textContent = '';
  if (!data.serviceId) return (err.textContent = 'กรุณาเลือกบริการ');
  if (!data.time) return (err.textContent = 'กรุณาเลือกเวลา');
  if (!data.name.trim()) return (err.textContent = 'กรุณากรอกชื่อ');
  if (!/^\+?\d{9,12}$/.test(data.phone.replace(/[\s-]/g, ''))) return (err.textContent = 'กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง');

  const btn = $('#submitBtn');
  btn.disabled = true; btn.textContent = 'กำลังบันทึก...';
  try {
    const res = await fetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
    const r = await res.json();
    if (!res.ok) { err.textContent = r.error || 'จองไม่สำเร็จ'; if (res.status === 409) loadSlots(); return; }
    $('#modalBody').innerHTML = `
      <p><strong>หมายเลขการจอง:</strong> #${r.id}</p>
      <p><strong>คุณ:</strong> ${esc(r.name)}</p>
      <p><strong>บริการ:</strong> ${esc(r.service)} (฿${thb(r.price)})</p>
      <p><strong>วันที่:</strong> ${thaiDate(r.date)}</p>
      <p><strong>เวลา:</strong> ${r.time} – ${r.endTime} น.</p>
      <p class="muted" style="margin-top:.6rem">ทางร้านจะติดต่อกลับเพื่อยืนยันค่ะ</p>`;
    $('#modal').hidden = false;
    form.reset();
    $('#dateInput').value = today;
    loadSlots();
  } catch {
    err.textContent = 'เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่';
  } finally {
    btn.disabled = false; btn.textContent = 'ยืนยันการจอง';
  }
});

loadServices();
