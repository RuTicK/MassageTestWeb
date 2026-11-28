import { neon } from '@neondatabase/serverless';

let _sql;
export function db() {
  if (!_sql) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
    _sql = neon(process.env.DATABASE_URL);
  }
  return _sql;
}
export function sql(...args) {
  return db()(...args);
}

export const SHOP = {
  openMin: 10 * 60,   // 10:00
  closeMin: 22 * 60,  // 22:00
  slotStep: 30,       // นาที
  capacity: Number(process.env.SHOP_CAPACITY || 3), // จำนวนหมอนวดที่รับพร้อมกันได้
};

export const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
export const toTime = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// วันที่/เวลาปัจจุบันตามเวลาประเทศไทย
export function bangkokNow() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const g = (t) => parts.find((p) => p.type === t).value;
  return { date: `${g('year')}-${g('month')}-${g('day')}`, minutes: Number(g('hour')) * 60 + Number(g('minute')) };
}

export async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}

export function isAdmin(req) {
  const key = req.headers['x-admin-key'];
  return Boolean(process.env.ADMIN_PASSWORD) && key === process.env.ADMIN_PASSWORD;
}

// คืนช่วงเวลาที่ยังว่างของบริการหนึ่งในวันหนึ่ง
export async function availableSlots(date, durationMin) {
  const rows = await sql`
    SELECT start_time::text AS s, end_time::text AS e FROM bookings
    WHERE booking_date = ${date} AND status <> 'cancelled'`;
  const busy = rows.map((r) => [toMin(r.s), toMin(r.e)]);
  const now = bangkokNow();
  const slots = [];
  for (let start = SHOP.openMin; start + durationMin <= SHOP.closeMin; start += SHOP.slotStep) {
    const end = start + durationMin;
    if (date === now.date && start <= now.minutes + 30) continue; // ต้องจองล่วงหน้าอย่างน้อย 30 นาที
    // นับจำนวนการจองที่ซ้อนสูงสุดภายในช่วงนี้
    let peak = 0;
    for (let t = start; t < end; t += 15) {
      const n = busy.filter(([s, e]) => s <= t && t < e).length;
      if (n > peak) peak = n;
    }
    if (peak < SHOP.capacity) slots.push(toTime(start));
  }
  return slots;
}

// ตรวจว่าช่วงเวลานี้ยังรับได้หรือไม่ (ไม่สนเวลาปัจจุบัน) excludeId = การจองที่กำลังแก้ไข
export async function hasCapacity(date, startMin, endMin, excludeId = 0) {
  const rows = await sql`
    SELECT start_time::text AS s, end_time::text AS e FROM bookings
    WHERE booking_date = ${date} AND status <> 'cancelled' AND id <> ${excludeId}`;
  const busy = rows.map((r) => [toMin(r.s), toMin(r.e)]);
  for (let t = startMin; t < endMin; t += 15) {
    if (busy.filter(([s, e]) => s <= t && t < e).length >= SHOP.capacity) return false;
  }
  return true;
}
