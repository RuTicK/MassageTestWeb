import { notifyStaff } from './line.js';
import { sql, availableSlots, bangkokNow, toMin, toTime, hasCapacity, SHOP } from './db.js';

export const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function parseCustomer(body) {
  const name = clean(body.name, 100);
  const phone = clean(body.phone, 20).replace(/[^0-9+]/g, '');
  const email = clean(body.email, 120) || null;
  const lineId = clean(body.lineId ?? body.line_id, 60) || null;
  if (!name) throw new HttpError(400, 'กรุณากรอกชื่อ');
  if (!/^\+?\d{9,12}$/.test(phone)) throw new HttpError(400, 'เบอร์โทรศัพท์ไม่ถูกต้อง');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'อีเมลไม่ถูกต้อง');
  return { name, phone, email, lineId };
}

export async function upsertCustomer({ name, phone, email, lineId }) {
  const [c] = await sql`
    INSERT INTO customers (name, phone, email, line_id)
    VALUES (${name}, ${phone}, ${email}, ${lineId})
    ON CONFLICT (phone) DO UPDATE SET
      name = EXCLUDED.name,
      email = COALESCE(EXCLUDED.email, customers.email),
      line_id = COALESCE(EXCLUDED.line_id, customers.line_id),
      updated_at = now()
    RETURNING id`;
  return c.id;
}

// admin = true: จองย้อนเวลาได้ / force = true: เกินจำนวนที่รับได้
export async function createBooking(body, { admin = false } = {}) {
  const cust = parseCustomer(body);
  const note = clean(body.note, 500) || null;
  const date = clean(body.date, 10);
  const time = clean(body.time, 5);
  const serviceId = Number(body.serviceId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || !serviceId) {
    throw new HttpError(400, 'กรุณาเลือกบริการ วันที่ และเวลา');
  }
  const [svc] = await sql`SELECT id, name, duration_min, price FROM services WHERE id = ${serviceId} AND (active OR ${admin})`;
  if (!svc) throw new HttpError(404, 'ไม่พบบริการ');
  const start = toMin(time), end = start + svc.duration_min;

  if (admin) {
    if (start < 0 || end > 24 * 60) throw new HttpError(400, 'เวลาไม่ถูกต้อง');
    if (!body.force && !(await hasCapacity(date, start, end))) {
      throw new HttpError(409, `ช่วงเวลานี้มีลูกค้าเต็ม ${SHOP.capacity} คนแล้ว`);
    }
  } else {
    if (date < bangkokNow().date) throw new HttpError(400, 'ไม่สามารถจองย้อนหลังได้');
    const slots = await availableSlots(date, svc.duration_min);
    if (!slots.includes(time)) throw new HttpError(409, 'ช่วงเวลานี้เต็มแล้ว กรุณาเลือกเวลาอื่น');
  }

  const customerId = await upsertCustomer(cust);
  const status = admin && ['pending', 'confirmed', 'completed'].includes(body.status) ? body.status : 'pending';
  const source = admin ? 'admin' : body.source === 'line' ? 'line' : 'web';
  const [b] = await sql`
    INSERT INTO bookings (customer_id, service_id, booking_date, start_time, end_time, note, status, source)
    VALUES (${customerId}, ${svc.id}, ${date}, ${time}, ${toTime(end)}, ${note}, ${status}, ${source})
    RETURNING id`;
  if (!admin) {
    const d = new Date(date + 'T00:00:00Z').toLocaleDateString('th-TH', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
    await notifyStaff(`🔔 การจองใหม่ #${b.id} (${source === 'line' ? 'LINE' : 'เว็บ'})\n${svc.name} · ${svc.price} บาท\n📅 ${d} ${time}–${toTime(end)}\n👤 ${cust.name} ${cust.phone}${note ? '\n📝 ' + note : ''}\nจัดการได้ที่ https://massage-test-web.vercel.app/admin`);
  }
  return { id: b.id, service: svc.name, price: svc.price, date, time, endTime: toTime(end), name: cust.name };
}

export function sendError(res, e) {
  if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
  console.error(e);
  return res.status(500).json({ error: 'เกิดข้อผิดพลาด กรุณาลองใหม่' });
}
