import { readJson } from '../lib/db.js';
import { runAssistant } from '../lib/ai.js';

const MAX_TURNS = 12;
const MAX_CHARS = 600;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: 'แชทยังไม่พร้อมใช้งาน' });
  try {
    const body = await readJson(req);
    const history = (Array.isArray(body.messages) ? body.messages : [])
      .filter((m) => ['user', 'assistant'].includes(m?.role) && typeof m.content === 'string')
      .slice(-MAX_TURNS)
      .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }));
    if (!history.length || history.at(-1).role !== 'user') return res.status(400).json({ error: 'ไม่มีข้อความ' });
    const { reply } = await runAssistant(history, { channel: 'web' });
    res.status(200).json({ reply });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'ขออภัยค่ะ ระบบแชทขัดข้องชั่วคราว รบกวนโทร 02-123-4567 นะคะ' });
  }
}
