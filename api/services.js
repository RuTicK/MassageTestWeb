import { sql } from '../lib/db.js';

export default async function handler(req, res) {
  try {
    const rows = await sql`
      SELECT id, slug, name, description, duration_min, price, image
      FROM services WHERE active ORDER BY sort_order, id`;
    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    res.status(200).json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'โหลดรายการบริการไม่สำเร็จ' });
  }
}
