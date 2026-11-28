import crypto from 'node:crypto';

const API = 'https://api.line.me/v2/bot';
const token = () => process.env.LINE_CHANNEL_ACCESS_TOKEN;
export const lineEnabled = () => Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN && process.env.LINE_CHANNEL_SECRET);

export function verifySignature(raw, signature) {
  if (!process.env.LINE_CHANNEL_SECRET || !signature) return false;
  const expected = crypto.createHmac('sha256', process.env.LINE_CHANNEL_SECRET).update(raw).digest('base64');
  const a = Buffer.from(expected), b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function call(path, body, method = 'POST') {
  if (!token()) return null;
  const r = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) console.error('LINE API', path, r.status, await r.text());
  return r;
}

export const QUICK_REPLY = {
  items: ['💆 ดูบริการและราคา', '📅 จองคิว', '🗓 คิวของฉัน', '📍 ที่ตั้งร้าน'].map((label) => ({
    type: 'action', action: { type: 'message', label: label.slice(0, 20), text: label.replace(/^\S+\s/, '') },
  })),
};

export const text = (t, quick = true) => ({ type: 'text', text: String(t).slice(0, 4900), ...(quick ? { quickReply: QUICK_REPLY } : {}) });
export const reply = (replyToken, messages) => call('/message/reply', { replyToken, messages });
export const push = (to, messages) => call('/message/push', { to, messages });
export const loading = (chatId) => call('/chat/loading/start', { chatId, loadingSeconds: 20 });

export async function profile(userId) {
  if (!token()) return null;
  const r = await fetch(`${API}/profile/${userId}`, { headers: { Authorization: `Bearer ${token()}` } });
  return r.ok ? r.json() : null;
}

// แจ้งพนักงาน (LINE_NOTIFY_USER_IDS = userId คั่นด้วย ,)
export async function notifyStaff(message) {
  const ids = (process.env.LINE_NOTIFY_USER_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!ids.length || !token()) return;
  await Promise.all(ids.map((id) => push(id, [text(message, false)]))).catch((e) => console.error(e));
}
