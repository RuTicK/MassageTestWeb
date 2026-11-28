// MCP server (Streamable HTTP, stateless) สำหรับวิเคราะห์ข้อมูลร้าน — อ่านอย่างเดียว
import crypto from 'node:crypto';
import { sql, db, readJson, bangkokNow } from '../lib/db.js';

const SERVER = { name: 'salasuk-backoffice', version: '1.0.0' };
const PROTOCOL = '2025-06-18';
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function range(a = {}) {
  const today = bangkokNow().date;
  const to = isDate(a.to) ? a.to : today;
  const from = isDate(a.from) ? a.from : addDays(to, -29);
  return { from, to };
}
const RANGE_PROPS = {
  from: { type: 'string', description: 'วันเริ่ม YYYY-MM-DD (ค่าเริ่มต้น 30 วันก่อน)' },
  to: { type: 'string', description: 'วันสิ้นสุด YYYY-MM-DD (ค่าเริ่มต้น วันนี้)' },
};

const TOOLS = [
  {
    name: 'get_overview',
    description: 'สรุปภาพรวมร้านในช่วงวันที่: จำนวนการจองแยกสถานะ รายได้จริง (completed) รายได้คาดการณ์ ค่าเฉลี่ยต่อบิล อัตรายกเลิก ลูกค้าใหม่/ลูกค้าเก่า',
    inputSchema: { type: 'object', properties: RANGE_PROPS },
    run: async (a) => {
      const { from, to } = range(a);
      const [o] = await sql`
        SELECT COUNT(*)::int AS total_bookings,
          COUNT(*) FILTER (WHERE status='pending')::int AS pending,
          COUNT(*) FILTER (WHERE status='confirmed')::int AS confirmed,
          COUNT(*) FILTER (WHERE status='completed')::int AS completed,
          COUNT(*) FILTER (WHERE status='cancelled')::int AS cancelled,
          COALESCE(SUM(s.price) FILTER (WHERE status='completed'),0)::int AS revenue_completed,
          COALESCE(SUM(s.price) FILTER (WHERE status<>'cancelled'),0)::int AS revenue_expected,
          ROUND(AVG(s.price) FILTER (WHERE status<>'cancelled'))::int AS avg_ticket,
          ROUND(100.0 * COUNT(*) FILTER (WHERE status='cancelled') / NULLIF(COUNT(*),0), 1) AS cancel_rate_pct,
          COUNT(DISTINCT b.customer_id) FILTER (WHERE status<>'cancelled')::int AS unique_customers,
          COALESCE(SUM(s.duration_min) FILTER (WHERE status<>'cancelled'),0)::int AS booked_minutes
        FROM bookings b JOIN services s ON s.id=b.service_id
        WHERE b.booking_date BETWEEN ${from} AND ${to}`;
      const [c] = await sql`
        SELECT COUNT(*) FILTER (WHERE first_date BETWEEN ${from} AND ${to})::int AS new_customers,
               COUNT(*) FILTER (WHERE first_date < ${from})::int AS returning_customers
        FROM (SELECT b.customer_id, MIN(b.booking_date) AS first_date FROM bookings b
              WHERE b.status<>'cancelled' GROUP BY b.customer_id
              HAVING bool_or(b.booking_date BETWEEN ${from} AND ${to})) t`;
      const [{ total_customers }] = await sql`SELECT COUNT(*)::int AS total_customers FROM customers`;
      return { from, to, ...o, ...c, total_customers_all_time: total_customers };
    },
  },
  {
    name: 'revenue_trend',
    description: 'แนวโน้มจำนวนการจองและรายได้ แยกตามวัน/สัปดาห์/เดือน',
    inputSchema: { type: 'object', properties: { ...RANGE_PROPS, group_by: { type: 'string', enum: ['day', 'week', 'month'], description: 'ค่าเริ่มต้น day' } } },
    run: async (a) => {
      const { from, to } = range(a);
      const g = ['day', 'week', 'month'].includes(a.group_by) ? a.group_by : 'day';
      const rows = await sql`
        SELECT date_trunc(${g}, p)::date::text AS period,
          COUNT(b.id) FILTER (WHERE b.status<>'cancelled')::int AS bookings,
          COUNT(b.id) FILTER (WHERE b.status='cancelled')::int AS cancelled,
          COALESCE(SUM(s.price) FILTER (WHERE b.status='completed'),0)::int AS revenue_completed,
          COALESCE(SUM(s.price) FILTER (WHERE b.status<>'cancelled'),0)::int AS revenue_expected
        FROM generate_series(${from}::date, ${to}::date, '1 day') p
        LEFT JOIN bookings b ON b.booking_date = p::date
        LEFT JOIN services s ON s.id = b.service_id
        GROUP BY 1 ORDER BY 1`;
      return { from, to, group_by: g, rows };
    },
  },
  {
    name: 'service_performance',
    description: 'ผลงานของแต่ละบริการ: จำนวนจอง รายได้ สัดส่วน อัตรายกเลิก',
    inputSchema: { type: 'object', properties: RANGE_PROPS },
    run: async (a) => {
      const { from, to } = range(a);
      const rows = await sql`
        SELECT s.id, s.name, s.price, s.duration_min, s.active,
          COUNT(b.id) FILTER (WHERE b.status<>'cancelled')::int AS bookings,
          COUNT(b.id) FILTER (WHERE b.status='cancelled')::int AS cancelled,
          COALESCE(SUM(s.price) FILTER (WHERE b.status='completed'),0)::int AS revenue_completed,
          COALESCE(SUM(s.price) FILTER (WHERE b.status<>'cancelled'),0)::int AS revenue_expected
        FROM services s LEFT JOIN bookings b ON b.service_id=s.id AND b.booking_date BETWEEN ${from} AND ${to}
        GROUP BY s.id ORDER BY bookings DESC, s.sort_order`;
      return { from, to, rows };
    },
  },
  {
    name: 'peak_times',
    description: 'ช่วงเวลาที่ลูกค้าจองมากที่สุด แยกตามวันในสัปดาห์และชั่วโมง ใช้วางแผนพนักงาน',
    inputSchema: { type: 'object', properties: RANGE_PROPS },
    run: async (a) => {
      const { from, to } = range(a);
      const by_weekday = await sql`
        SELECT EXTRACT(ISODOW FROM booking_date)::int AS iso_weekday, to_char(booking_date,'Dy') AS weekday, COUNT(*)::int AS bookings
        FROM bookings WHERE status<>'cancelled' AND booking_date BETWEEN ${from} AND ${to} GROUP BY 1,2 ORDER BY 1`;
      const by_hour = await sql`
        SELECT EXTRACT(HOUR FROM start_time)::int AS hour, COUNT(*)::int AS bookings
        FROM bookings WHERE status<>'cancelled' AND booking_date BETWEEN ${from} AND ${to} GROUP BY 1 ORDER BY 1`;
      return { from, to, by_weekday, by_hour };
    },
  },
  {
    name: 'customer_insights',
    description: 'วิเคราะห์ลูกค้า: ลูกค้าประจำ (ใช้จ่ายสูงสุด), อัตราการกลับมาใช้ซ้ำ, ลูกค้าที่หายไปนาน (เพื่อทำการตลาดดึงกลับ)',
    inputSchema: { type: 'object', properties: {
      limit: { type: 'integer', description: 'จำนวนรายชื่อ (ค่าเริ่มต้น 10, สูงสุด 100)' },
      inactive_days: { type: 'integer', description: 'ถือว่าหายไปถ้าไม่มาเกินกี่วัน (ค่าเริ่มต้น 60)' },
    } },
    run: async (a) => {
      const limit = Math.min(Math.max(Number(a.limit) || 10, 1), 100);
      const inactive = Math.max(Number(a.inactive_days) || 60, 1);
      const today = bangkokNow().date;
      const top = await sql`
        SELECT c.id, c.name, c.phone, (c.line_user_id IS NOT NULL) AS on_line,
          COUNT(b.id) FILTER (WHERE b.status<>'cancelled')::int AS visits,
          COALESCE(SUM(s.price) FILTER (WHERE b.status='completed'),0)::int AS spent,
          MAX(b.booking_date) FILTER (WHERE b.status<>'cancelled')::text AS last_visit
        FROM customers c LEFT JOIN bookings b ON b.customer_id=c.id LEFT JOIN services s ON s.id=b.service_id
        GROUP BY c.id ORDER BY spent DESC, visits DESC LIMIT ${limit}`;
      const [r] = await sql`
        SELECT COUNT(*)::int AS customers_with_bookings,
          COUNT(*) FILTER (WHERE n >= 2)::int AS repeat_customers,
          ROUND(100.0 * COUNT(*) FILTER (WHERE n >= 2) / NULLIF(COUNT(*),0), 1) AS repeat_rate_pct
        FROM (SELECT customer_id, COUNT(*) n FROM bookings WHERE status<>'cancelled' GROUP BY customer_id) t`;
      const lapsed = await sql`
        SELECT c.id, c.name, c.phone, (c.line_user_id IS NOT NULL) AS on_line, MAX(b.booking_date)::text AS last_visit, COUNT(*)::int AS visits
        FROM customers c JOIN bookings b ON b.customer_id=c.id AND b.status<>'cancelled'
        GROUP BY c.id HAVING MAX(b.booking_date) < ${today}::date - ${inactive}::int
        ORDER BY visits DESC, last_visit DESC LIMIT ${limit}`;
      return { top_customers: top, retention: r, lapsed_customers: { inactive_days: inactive, rows: lapsed } };
    },
  },
  {
    name: 'booking_sources',
    description: 'สัดส่วนช่องทางการจอง (เว็บ / LINE / หน้าร้าน) และอัตรายกเลิกของแต่ละช่องทาง',
    inputSchema: { type: 'object', properties: RANGE_PROPS },
    run: async (a) => {
      const { from, to } = range(a);
      const rows = await sql`
        SELECT b.source, COUNT(*)::int AS bookings,
          COUNT(*) FILTER (WHERE b.status='cancelled')::int AS cancelled,
          COALESCE(SUM(s.price) FILTER (WHERE b.status<>'cancelled'),0)::int AS revenue_expected
        FROM bookings b JOIN services s ON s.id=b.service_id
        WHERE b.booking_date BETWEEN ${from} AND ${to} GROUP BY 1 ORDER BY 2 DESC`;
      return { from, to, rows };
    },
  },
  {
    name: 'list_bookings',
    description: 'รายการการจองแบบละเอียด กรองตามช่วงวันที่และสถานะ',
    inputSchema: { type: 'object', properties: {
      ...RANGE_PROPS,
      status: { type: 'string', enum: ['pending', 'confirmed', 'completed', 'cancelled'] },
      limit: { type: 'integer', description: 'ค่าเริ่มต้น 50, สูงสุด 500' },
    } },
    run: async (a) => {
      const { from, to } = range(a);
      const status = ['pending', 'confirmed', 'completed', 'cancelled'].includes(a.status) ? a.status : null;
      const limit = Math.min(Math.max(Number(a.limit) || 50, 1), 500);
      const rows = await sql`
        SELECT b.id, b.booking_date::text AS date, to_char(b.start_time,'HH24:MI') AS time, b.status, b.source,
               s.name AS service, s.price, c.name AS customer, c.phone, b.note
        FROM bookings b JOIN services s ON s.id=b.service_id JOIN customers c ON c.id=b.customer_id
        WHERE b.booking_date BETWEEN ${from} AND ${to} AND (${status}::text IS NULL OR b.status=${status})
        ORDER BY b.booking_date DESC, b.start_time DESC LIMIT ${limit}`;
      return { from, to, count: rows.length, rows };
    },
  },
  {
    name: 'query_sql',
    description: `รัน SQL แบบอ่านอย่างเดียว (SELECT) บน Postgres สำหรับการวิเคราะห์ที่เครื่องมืออื่นไม่ครอบคลุม ผลลัพธ์สูงสุด 500 แถว
ตาราง:
- customers(id, name, phone, email, line_id, line_user_id, line_display_name, notes, created_at, updated_at)
- services(id, slug, name, description, duration_min, price, image, active, sort_order)
- bookings(id, customer_id→customers, service_id→services, booking_date date, start_time time, end_time time, note, status ['pending','confirmed','completed','cancelled'], source ['web','line','admin'], created_at)
- line_messages(id, line_user_id, role, content, created_at) — ประวัติแชท LINE
ราคาอยู่ที่ services.price (บาท) รายได้จริงให้นับเฉพาะ status='completed' เขตเวลา Asia/Bangkok`,
    inputSchema: { type: 'object', properties: { sql: { type: 'string', description: 'คำสั่ง SELECT เดียว' } }, required: ['sql'] },
    run: async (a) => {
      const q = String(a.sql || '').trim().replace(/;+\s*$/, '');
      if (!/^(select|with)\b/i.test(q)) throw new Error('อนุญาตเฉพาะคำสั่ง SELECT / WITH');
      if (q.includes(';')) throw new Error('รันได้ทีละคำสั่งเท่านั้น');
      const n = db();
      const [, rows] = await n.transaction([
        n.query("SET LOCAL statement_timeout = '8s'"),
        n.query(`SELECT * FROM (${q}) _q LIMIT 500`),
      ], { readOnly: true });
      return { row_count: rows.length, rows };
    },
  },
];

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

function authorized(req) {
  const expected = process.env.MCP_TOKEN;
  if (!expected) return false;
  const h = String(req.headers.authorization || '');
  const given = h.startsWith('Bearer ') ? h.slice(7) : String(req.query?.key || '');
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handle(msg) {
  const { id, method, params = {} } = msg || {};
  if (id === undefined || id === null) return null; // notification
  switch (method) {
    case 'initialize':
      return ok(id, {
        protocolVersion: params.protocolVersion || PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER,
        instructions: 'ข้อมูลหลังบ้านร้านนวด ศาลาสุข (อ่านอย่างเดียว) ใช้ get_overview เพื่อเริ่มต้น ราคาเป็นบาท เวลาเป็น Asia/Bangkok',
      });
    case 'ping': return ok(id, {});
    case 'tools/list':
      return ok(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema, annotations: { readOnlyHint: true } })) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) return fail(id, -32602, `Unknown tool: ${params.name}`);
      try {
        const data = await tool.run(params.arguments || {});
        return ok(id, { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: data });
      } catch (e) {
        return ok(id, { isError: true, content: [{ type: 'text', text: `Error: ${e.message}` }] });
      }
    }
    case 'resources/list': return ok(id, { resources: [] });
    case 'prompts/list': return ok(id, { prompts: [] });
    default: return fail(id, -32601, `Method not found: ${method}`);
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') return res.status(405).setHeader('Allow', 'POST').end();
  if (req.method === 'DELETE') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).end();
  if (!authorized(req)) return res.status(401).json(fail(null, -32001, 'Unauthorized'));
  let body;
  try { body = await readJson(req); } catch { return res.status(400).json(fail(null, -32700, 'Parse error')); }
  const out = Array.isArray(body) ? (await Promise.all(body.map(handle))).filter(Boolean) : await handle(body);
  if (!out || (Array.isArray(out) && !out.length)) return res.status(202).end();
  res.setHeader('Content-Type', 'application/json');
  res.status(200).json(out);
}
