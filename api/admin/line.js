import { isAdmin } from '../../lib/db.js';

const API = 'https://api.line.me/v2/bot';
const WEBHOOK = 'https://massage-test-web.vercel.app/api/line';

async function call(path, method = 'GET', body) {
  const r = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}

// GET: สถานะการเชื่อมต่อ LINE OA · POST: ตั้ง Webhook URL และทดสอบ
export default async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
  res.setHeader('Cache-Control', 'no-store');
  if (!process.env.LINE_CHANNEL_ACCESS_TOKEN) return res.status(200).json({ connected: false });
  try {
    if (req.method === 'POST') {
      const set = await call('/channel/webhook/endpoint', 'PUT', { endpoint: WEBHOOK });
      const test = await call('/channel/webhook/test', 'POST', { endpoint: WEBHOOK });
      return res.status(200).json({ set, test });
    }
    const [info, webhook] = await Promise.all([call('/info'), call('/channel/webhook/endpoint')]);
    res.status(200).json({ connected: info.status === 200, info: info.data, webhook: webhook.data });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'เชื่อมต่อ LINE ไม่สำเร็จ' });
  }
}
