import { sql, isAdmin, readJson } from '../../lib/db.js';

const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];

export default async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.from || '') ? req.query.from : '1900-01-01';
      const to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.to || '') ? req.query.to : '2999-12-31';
      const rows = await sql`
        SELECT b.id, b.booking_date::text AS date, to_char(b.start_time,'HH24:MI') AS time,
               to_char(b.end_time,'HH24:MI') AS end_time, b.status, b.note, b.created_at,
               s.name AS service, s.price, c.name, c.phone, c.email, c.line_id
        FROM bookings b JOIN services s ON s.id = b.service_id JOIN customers c ON c.id = b.customer_id
        WHERE b.booking_date BETWEEN ${from} AND ${to}
        ORDER BY b.booking_date, b.start_time`;
      return res.status(200).json(rows);
    }
    if (req.method === 'PATCH') {
      const { id, status } = await readJson(req);
      if (!STATUSES.includes(status)) return res.status(400).json({ error: 'สถานะไม่ถูกต้อง' });
      const rows = await sql`UPDATE bookings SET status = ${status} WHERE id = ${Number(id)} RETURNING id`;
      if (!rows.length) return res.status(404).json({ error: 'ไม่พบการจอง' });
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'เกิดข้อผิดพลาด' });
  }
}
