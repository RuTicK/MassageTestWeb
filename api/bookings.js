import { sql, readJson, availableSlots, bangkokNow, toMin, toTime } from '../lib/db.js';

const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  let body;
  try { body = await readJson(req); } catch { return res.status(400).json({ error: 'ข้อมูลไม่ถูกต้อง' }); }

  const name = clean(body.name, 100);
  const phone = clean(body.phone, 20).replace(/[^0-9+]/g, '');
  const email = clean(body.email, 120) || null;
  const lineId = clean(body.lineId, 60) || null;
  const note = clean(body.note, 500) || null;
  const date = clean(body.date, 10);
  const time = clean(body.time, 5);
  const serviceId = Number(body.serviceId);

  if (!name) return res.status(400).json({ error: 'กรุณากรอกชื่อ' });
  if (!/^\+?\d{9,12}$/.test(phone)) return res.status(400).json({ error: 'เบอร์โทรศัพท์ไม่ถูกต้อง' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'อีเมลไม่ถูกต้อง' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || !serviceId) {
    return res.status(400).json({ error: 'กรุณาเลือกบริการ วันที่ และเวลา' });
  }
  if (date < bangkokNow().date) return res.status(400).json({ error: 'ไม่สามารถจองย้อนหลังได้' });

  try {
    const [svc] = await sql`SELECT id, name, duration_min, price FROM services WHERE id = ${serviceId} AND active`;
    if (!svc) return res.status(404).json({ error: 'ไม่พบบริการ' });

    const slots = await availableSlots(date, svc.duration_min);
    if (!slots.includes(time)) return res.status(409).json({ error: 'ช่วงเวลานี้เต็มแล้ว กรุณาเลือกเวลาอื่น' });

    const [customer] = await sql`
      INSERT INTO customers (name, phone, email, line_id)
      VALUES (${name}, ${phone}, ${email}, ${lineId})
      ON CONFLICT (phone) DO UPDATE SET
        name = EXCLUDED.name,
        email = COALESCE(EXCLUDED.email, customers.email),
        line_id = COALESCE(EXCLUDED.line_id, customers.line_id),
        updated_at = now()
      RETURNING id`;

    const endTime = toTime(toMin(time) + svc.duration_min);
    const [booking] = await sql`
      INSERT INTO bookings (customer_id, service_id, booking_date, start_time, end_time, note)
      VALUES (${customer.id}, ${svc.id}, ${date}, ${time}, ${endTime}, ${note})
      RETURNING id`;

    res.status(201).json({
      id: booking.id, service: svc.name, price: svc.price, date, time, endTime, name,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'บันทึกการจองไม่สำเร็จ กรุณาลองใหม่' });
  }
}
