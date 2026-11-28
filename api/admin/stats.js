import { sql, isAdmin, bangkokNow, SHOP } from '../../lib/db.js';
import { sendError } from '../../lib/booking.js';

export default async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    const today = bangkokNow().date;
    const [summary] = await sql`
      SELECT
        COUNT(*) FILTER (WHERE booking_date = ${today} AND status <> 'cancelled')::int AS today,
        COUNT(*) FILTER (WHERE status = 'pending' AND booking_date >= ${today})::int AS pending,
        COUNT(*) FILTER (WHERE booking_date > ${today} AND status <> 'cancelled')::int AS upcoming,
        COALESCE(SUM(s.price) FILTER (WHERE booking_date = ${today} AND status <> 'cancelled'), 0)::int AS today_revenue,
        COALESCE(SUM(s.price) FILTER (WHERE date_trunc('month', booking_date) = date_trunc('month', ${today}::date) AND status = 'completed'), 0)::int AS month_revenue,
        COUNT(*) FILTER (WHERE date_trunc('month', booking_date) = date_trunc('month', ${today}::date) AND status = 'cancelled')::int AS month_cancelled
      FROM bookings b JOIN services s ON s.id = b.service_id`;
    const [{ customers, new_customers }] = await sql`
      SELECT COUNT(*)::int AS customers,
             COUNT(*) FILTER (WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Bangkok'))::int AS new_customers
      FROM customers`;
    const week = await sql`
      SELECT d::date::text AS date,
             COUNT(b.id) FILTER (WHERE b.status <> 'cancelled')::int AS bookings,
             COALESCE(SUM(s.price) FILTER (WHERE b.status <> 'cancelled'), 0)::int AS revenue
      FROM generate_series(${today}::date, ${today}::date + 6, '1 day') d
      LEFT JOIN bookings b ON b.booking_date = d::date
      LEFT JOIN services s ON s.id = b.service_id
      GROUP BY d ORDER BY d`;
    const top = await sql`
      SELECT s.name, COUNT(b.id)::int AS n
      FROM services s JOIN bookings b ON b.service_id = s.id AND b.status <> 'cancelled'
        AND b.booking_date >= ${today}::date - 30
      GROUP BY s.name ORDER BY n DESC LIMIT 5`;
    const next = await sql`
      SELECT b.id, b.booking_date::text AS date, to_char(b.start_time,'HH24:MI') AS time, b.status,
             s.name AS service, c.name, c.phone
      FROM bookings b JOIN services s ON s.id = b.service_id JOIN customers c ON c.id = b.customer_id
      WHERE b.booking_date >= ${today} AND b.status IN ('pending','confirmed')
      ORDER BY b.booking_date, b.start_time LIMIT 8`;
    res.status(200).json({ todayDate: today, capacity: SHOP.capacity, open: SHOP.openMin, close: SHOP.closeMin, ...summary, customers, new_customers, week, top, next });
  } catch (e) {
    sendError(res, e);
  }
}
