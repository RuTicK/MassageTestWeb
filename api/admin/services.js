import { sql, isAdmin, readJson } from '../../lib/db.js';
import { sendError, HttpError, clean } from '../../lib/booking.js';

function parse(body) {
  const name = clean(body.name, 100);
  const description = clean(body.description, 500) || null;
  const duration = Number(body.duration_min);
  const price = Number(body.price);
  const image = clean(body.image, 200) || null;
  const active = body.active !== false;
  const sortOrder = Number(body.sort_order) || 0;
  if (!name) throw new HttpError(400, 'กรุณากรอกชื่อบริการ');
  if (!Number.isInteger(duration) || duration < 15 || duration > 480 || duration % 15) throw new HttpError(400, 'ระยะเวลาต้องเป็นทวีคูณของ 15 นาที (15–480)');
  if (!Number.isInteger(price) || price < 0) throw new HttpError(400, 'ราคาไม่ถูกต้อง');
  return { name, description, duration, price, image, active, sortOrder };
}

export default async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const rows = await sql`
        SELECT s.*, COUNT(b.id) FILTER (WHERE b.status <> 'cancelled')::int AS bookings
        FROM services s LEFT JOIN bookings b ON b.service_id = s.id
        GROUP BY s.id ORDER BY s.sort_order, s.id`;
      return res.status(200).json(rows);
    }
    const body = await readJson(req);
    if (req.method === 'POST') {
      const s = parse(body);
      const slug = 'svc-' + Date.now().toString(36);
      const [r] = await sql`
        INSERT INTO services (slug, name, description, duration_min, price, image, active, sort_order)
        VALUES (${slug}, ${s.name}, ${s.description}, ${s.duration}, ${s.price}, ${s.image}, ${s.active}, ${s.sortOrder})
        RETURNING id`;
      return res.status(201).json(r);
    }
    if (req.method === 'PATCH') {
      const id = Number(body.id);
      if (Object.keys(body).length === 2 && 'active' in body) {
        await sql`UPDATE services SET active = ${Boolean(body.active)} WHERE id = ${id}`;
        return res.status(200).json({ ok: true });
      }
      const s = parse(body);
      const rows = await sql`
        UPDATE services SET name = ${s.name}, description = ${s.description}, duration_min = ${s.duration},
          price = ${s.price}, image = ${s.image}, active = ${s.active}, sort_order = ${s.sortOrder}
        WHERE id = ${id} RETURNING id`;
      if (!rows.length) throw new HttpError(404, 'ไม่พบบริการ');
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM bookings WHERE service_id = ${Number(body.id)}`;
      if (n > 0) throw new HttpError(409, 'บริการนี้มีประวัติการจองแล้ว ลบไม่ได้ ให้ปิดการใช้งานแทน');
      await sql`DELETE FROM services WHERE id = ${Number(body.id)}`;
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    sendError(res, e);
  }
}
