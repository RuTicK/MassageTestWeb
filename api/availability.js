import { sql, availableSlots, bangkokNow } from '../lib/db.js';

export default async function handler(req, res) {
  const { date, serviceId } = req.query;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !serviceId) {
    return res.status(400).json({ error: 'กรุณาระบุวันที่และบริการ' });
  }
  if (date < bangkokNow().date) return res.status(200).json({ slots: [] });
  try {
    const [svc] = await sql`SELECT duration_min FROM services WHERE id = ${Number(serviceId)} AND active`;
    if (!svc) return res.status(404).json({ error: 'ไม่พบบริการ' });
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ slots: await availableSlots(date, svc.duration_min) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'ตรวจสอบคิวว่างไม่สำเร็จ' });
  }
}
