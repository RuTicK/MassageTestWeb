import { sql, isAdmin, readJson } from '../../lib/db.js';
import { parseCustomer, sendError, HttpError, clean } from '../../lib/booking.js';

export default async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET' && req.query.id) {
      const id = Number(req.query.id);
      const [c] = await sql`SELECT id, name, phone, email, line_id, notes, created_at, line_display_name, (line_user_id IS NOT NULL) AS has_line FROM customers WHERE id = ${id}`;
      if (!c) throw new HttpError(404, 'ไม่พบลูกค้า');
      c.bookings = await sql`
        SELECT b.id, b.booking_date::text AS date, to_char(b.start_time,'HH24:MI') AS time, b.status, b.note, b.source,
               s.name AS service, s.price
        FROM bookings b JOIN services s ON s.id = b.service_id
        WHERE b.customer_id = ${id} ORDER BY b.booking_date DESC, b.start_time DESC`;
      return res.status(200).json(c);
    }
    if (req.method === 'GET') {
      const rows = await sql`
        SELECT c.id, c.name, c.phone, c.email, c.line_id, c.notes, c.created_at, c.line_display_name, (c.line_user_id IS NOT NULL) AS has_line,
               COUNT(b.id) FILTER (WHERE b.status <> 'cancelled')::int AS visits,
               COALESCE(SUM(s.price) FILTER (WHERE b.status = 'completed'), 0)::int AS spent,
               MAX(b.booking_date) FILTER (WHERE b.status <> 'cancelled')::text AS last_visit
        FROM customers c
        LEFT JOIN bookings b ON b.customer_id = c.id
        LEFT JOIN services s ON s.id = b.service_id
        GROUP BY c.id ORDER BY c.created_at DESC`;
      return res.status(200).json(rows);
    }
    if (req.method === 'PATCH') {
      const body = await readJson(req);
      const c = parseCustomer(body);
      const notes = clean(body.notes, 1000) || null;
      try {
        const rows = await sql`
          UPDATE customers SET name = ${c.name}, phone = ${c.phone}, email = ${c.email}, line_id = ${c.lineId},
            notes = ${notes}, updated_at = now()
          WHERE id = ${Number(body.id)} RETURNING id`;
        if (!rows.length) throw new HttpError(404, 'ไม่พบลูกค้า');
      } catch (e) {
        if (e.code === '23505') throw new HttpError(409, 'เบอร์โทรนี้มีลูกค้าคนอื่นใช้อยู่แล้ว');
        throw e;
      }
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    sendError(res, e);
  }
}
