import { sql } from '../lib/db.js';
import { runAssistant } from '../lib/ai.js';
import { verifySignature, reply, push, loading, profile, text } from '../lib/line.js';

const GREETING = `สวัสดีค่ะ ยินดีต้อนรับสู่ ศาลาสุข นวดแผนไทย 🌸

น้องสุขช่วยคุณได้ทุกอย่างผ่าน LINE เลยค่ะ
- สอบถามบริการ ราคา และเวลาเปิด
- เช็กคิวว่างและจองคิว
- ดูคิวของฉัน / ยกเลิกคิว

พิมพ์คุยได้เลย หรือกดปุ่มด้านล่างค่ะ 👇`;

async function rawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body);
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  return Buffer.concat(chunks);
}

async function handleText(ev) {
  const userId = ev.source?.userId;
  const msg = ev.message.text.trim().slice(0, 600);
  if (!userId) return reply(ev.replyToken, [text('ขออภัยค่ะ รองรับเฉพาะแชทส่วนตัว')]);

  // ใช้หา userId ของพนักงาน เพื่อตั้งค่ารับแจ้งเตือน
  if (msg.toLowerCase() === '#myid') return reply(ev.replyToken, [text(`LINE userId ของคุณคือ\n${userId}`, false)]);
  if (msg === 'เริ่มใหม่' || msg.toLowerCase() === '#reset') {
    await sql`DELETE FROM line_messages WHERE line_user_id = ${userId}`;
    return reply(ev.replyToken, [text('เริ่มบทสนทนาใหม่แล้วค่ะ 🌸 มีอะไรให้น้องสุขช่วยคะ')]);
  }

  loading(userId).catch(() => {});
  const [prof, past] = await Promise.all([
    profile(userId).catch(() => null),
    sql`SELECT role, content FROM (
          SELECT id, role, content FROM line_messages
          WHERE line_user_id = ${userId} AND created_at > now() - interval '6 hours'
          ORDER BY id DESC LIMIT 14) t ORDER BY id`,
  ]);
  const history = [...past.map((m) => ({ role: m.role, content: m.content })), { role: 'user', content: msg }];

  let answer;
  try {
    ({ reply: answer } = await runAssistant(history, { channel: 'line', lineUserId: userId, displayName: prof?.displayName }));
  } catch (e) {
    console.error(e);
    answer = 'ขออภัยค่ะ ระบบขัดข้องชั่วคราว รบกวนลองใหม่อีกครั้ง หรือโทร 02-123-4567 นะคะ';
  }
  await sql`INSERT INTO line_messages (line_user_id, role, content) VALUES (${userId}, 'user', ${msg}), (${userId}, 'assistant', ${answer})`;
  const r = await reply(ev.replyToken, [text(answer)]);
  if (r && !r.ok) await push(userId, [text(answer)]); // reply token หมดอายุ
}

async function handleEvent(ev) {
  if (ev.type === 'follow') return reply(ev.replyToken, [text(GREETING)]);
  if (ev.type !== 'message') return;
  if (ev.message.type === 'text') return handleText(ev);
  if (ev.message.type === 'sticker') return reply(ev.replyToken, [text('ขอบคุณสำหรับสติกเกอร์ค่ะ 😊 มีอะไรให้น้องสุขช่วยไหมคะ')]);
  if (ev.message.type === 'location') return; // ไม่ต้องตอบ
  return reply(ev.replyToken, [text('ขออภัยค่ะ น้องสุขอ่านได้เฉพาะข้อความตัวอักษร รบกวนพิมพ์มาได้เลยนะคะ')]);
}

export default async function handler(req, res) {
  if (req.method === 'GET') return res.status(200).json({ ok: true, info: 'LINE webhook' });
  if (req.method !== 'POST') return res.status(405).end();
  const raw = await rawBody(req);
  if (!verifySignature(raw, req.headers['x-line-signature'])) return res.status(401).json({ error: 'invalid signature' });
  let body;
  try { body = JSON.parse(raw.toString('utf8')); } catch { return res.status(400).end(); }
  await Promise.all((body.events || []).map((ev) => handleEvent(ev).catch((e) => console.error('LINE event', e))));
  res.status(200).json({ ok: true });
}
