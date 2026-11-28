import { sql, isAdmin } from '../../lib/db.js';

export default async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    const rows = await sql`
      SELECT c.id, c.name, c.phone, c.email, c.line_id, c.created_at,
             COUNT(b.id) FILTER (WHERE b.status <> 'cancelled')::int AS visits,
             MAX(b.booking_date)::text AS last_visit
      FROM customers c LEFT JOIN bookings b ON b.customer_id = c.id
      GROUP BY c.id ORDER BY c.created_at DESC`;
    res.status(200).json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'เกิดข้อผิดพลาด' });
  }
}
