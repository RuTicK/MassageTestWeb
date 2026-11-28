import { sql, isAdmin, readJson, toMin, toTime, hasCapacity, SHOP } from '../../lib/db.js';
import { createBooking, sendError, HttpError, clean } from '../../lib/booking.js';

const STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'];
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

export default async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const from = isDate(req.query.from) ? req.query.from : '1900-01-01';
      const to = isDate(req.query.to) ? req.query.to : '2999-12-31';
      const status = STATUSES.includes(req.query.status) ? req.query.status : null;
      const q = clean(req.query.q, 60);
      const like = `%${q}%`;
      const rows = await sql`
        SELECT b.id, b.booking_date::text AS date, to_char(b.start_time,'HH24:MI') AS time,
               to_char(b.end_time,'HH24:MI') AS end_time, b.status, b.note, b.created_at,
               b.service_id, s.name AS service, s.price, b.customer_id, c.name, c.phone, c.email, c.line_id
        FROM bookings b JOIN services s ON s.id = b.service_id JOIN customers c ON c.id = b.customer_id
        WHERE b.booking_date BETWEEN ${from} AND ${to}
          AND (${status}::text IS NULL OR b.status = ${status})
          AND (${q} = '' OR c.name ILIKE ${like} OR c.phone LIKE ${like} OR b.id::text = ${q})
        ORDER BY b.booking_date, b.start_time, b.id
        LIMIT 1000`;
      return res.status(200).json(rows);
    }

    const body = await readJson(req);

    if (req.method === 'POST') {
      return res.status(201).json(await createBooking(body, { admin: true }));
    }

    if (req.method === 'PATCH') {
      const id = Number(body.id);
      const [cur] = await sql`
        SELECT b.*, b.booking_date::text AS d, to_char(b.start_time,'HH24:MI') AS t
        FROM bookings b WHERE b.id = ${id}`;
      if (!cur) throw new HttpError(404, 'ไม่พบการจอง');

      // เปลี่ยนสถานะอย่างเดียว
      if (body.status && Object.keys(body).every((k) => ['id', 'status'].includes(k))) {
        if (!STATUSES.includes(body.status)) throw new HttpError(400, 'สถานะไม่ถูกต้อง');
        if (cur.status === 'cancelled' && body.status !== 'cancelled') {
          const ok = await hasCapacity(cur.d, toMin(cur.t), toMin(cur.end_time), id);
          if (!ok) throw new HttpError(409, 'ช่วงเวลานี้เต็มแล้ว ไม่สามารถเปิดการจองนี้ใหม่ได้');
        }
        await sql`UPDATE bookings SET status = ${body.status} WHERE id = ${id}`;
        return res.status(200).json({ ok: true });
      }

      // แก้ไขรายละเอียด (วัน เวลา บริการ หมายเหตุ สถานะ)
      const date = isDate(body.date) ? body.date : cur.d;
      const time = /^\d{2}:\d{2}$/.test(body.time || '') ? body.time : cur.t;
      const serviceId = Number(body.serviceId) || cur.service_id;
      const status = STATUSES.includes(body.status) ? body.status : cur.status;
      const note = body.note !== undefined ? clean(body.note, 500) || null : cur.note;
      const [svc] = await sql`SELECT duration_min FROM services WHERE id = ${serviceId}`;
      if (!svc) throw new HttpError(404, 'ไม่พบบริการ');
      const start = toMin(time), end = start + svc.duration_min;
      if (end > 24 * 60) throw new HttpError(400, 'เวลาไม่ถูกต้อง');
      if (status !== 'cancelled' && !body.force && !(await hasCapacity(date, start, end, id))) {
        throw new HttpError(409, `ช่วงเวลานี้มีลูกค้าเต็ม ${SHOP.capacity} คนแล้ว`);
      }
      await sql`
        UPDATE bookings SET booking_date = ${date}, start_time = ${time}, end_time = ${toTime(end)},
          service_id = ${serviceId}, status = ${status}, note = ${note}
        WHERE id = ${id}`;
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'DELETE') {
      const rows = await sql`DELETE FROM bookings WHERE id = ${Number(body.id)} RETURNING id`;
      if (!rows.length) throw new HttpError(404, 'ไม่พบการจอง');
      return res.status(200).json({ ok: true });
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    if (e instanceof SyntaxError) return res.status(400).json({ error: 'ข้อมูลไม่ถูกต้อง' });
    sendError(res, e);
  }
}
