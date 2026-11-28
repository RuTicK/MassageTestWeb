import { readJson } from '../lib/db.js';
import { createBooking, sendError } from '../lib/booking.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const body = await readJson(req);
    res.status(201).json(await createBooking(body));
  } catch (e) {
    if (e instanceof SyntaxError) return res.status(400).json({ error: 'ข้อมูลไม่ถูกต้อง' });
    sendError(res, e);
  }
}
