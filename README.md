# ศาลาสุข นวดแผนไทย — เว็บไซต์ร้านนวด + ระบบจองคิว

- หน้าเว็บ: HTML/CSS/JS ล้วน (`public/`) โทนสีน้ำตาลสไตล์ไทย
- API: Vercel Serverless Functions (`api/`)
- ฐานข้อมูล: Neon Postgres (`customers`, `services`, `bookings`)
- หน้าหลังร้าน: `/admin` (ดูคิว เปลี่ยนสถานะ ดูข้อมูลลูกค้า)

## Environment variables (ตั้งใน Vercel)
| ชื่อ | คำอธิบาย |
|---|---|
| `DATABASE_URL` | connection string ของ Neon |
| `ADMIN_PASSWORD` | รหัสผ่านเข้าหน้า `/admin` |
| `OPENAI_API_KEY` | key ของ OpenAI สำหรับแชทบอท (gpt-4o-mini) |
| `LINE_CHANNEL_SECRET` | Channel secret ของ LINE Messaging API |
| `LINE_CHANNEL_ACCESS_TOKEN` | Channel access token (long-lived) |
| `LINE_NOTIFY_USER_IDS` | (ไม่บังคับ) userId ของพนักงานที่รับแจ้งเตือนการจองใหม่ คั่นด้วย `,` (พิมพ์ `#myid` หา OA เพื่อดู userId) |
| `MCP_TOKEN` | token สำหรับ MCP server วิเคราะห์ข้อมูล (`/api/mcp`) |
| `SHOP_CAPACITY` | (ไม่บังคับ) จำนวนลูกค้าที่รับพร้อมกันได้ ค่าเริ่มต้น 3 |

## ปรับแก้ข้อมูลร้าน
- ชื่อร้าน ที่อยู่ เบอร์โทร: แก้ใน `public/index.html`
- เวลาเปิด-ปิด: `lib/db.js` (`SHOP.openMin` / `SHOP.closeMin`) และข้อความใน `index.html`
- บริการและราคา: แก้ในตาราง `services` บน Neon

## รันในเครื่อง
```
npm i -g vercel
vercel link && vercel env pull .env.local
vercel dev
```

## LINE OA
- Webhook URL: `https://massage-test-web.vercel.app/api/line`
- ลูกค้าคุยกับบอทใน LINE เพื่อถามข้อมูล เช็กคิว จองคิว ดูคิว และยกเลิกคิวได้
- พิมพ์ `เริ่มใหม่` เพื่อล้างบทสนทนา, `#myid` เพื่อดู LINE userId
- เมื่อร้านเปลี่ยนสถานะการจองในหน้า admin ลูกค้าที่จองผ่าน LINE จะได้รับข้อความแจ้งอัตโนมัติ

## MCP server (วิเคราะห์ข้อมูลหลังบ้าน)
- Endpoint: `https://massage-test-web.vercel.app/api/mcp` (Streamable HTTP, อ่านอย่างเดียว)
- ยืนยันตัวตนด้วย `Authorization: Bearer <MCP_TOKEN>` หรือ `?key=<MCP_TOKEN>`
- เครื่องมือ: get_overview, revenue_trend, service_performance, peak_times, customer_insights, booking_sources, list_bookings, query_sql
- Claude Code: `claude mcp add --transport http salasuk https://massage-test-web.vercel.app/api/mcp --header "Authorization: Bearer <MCP_TOKEN>"`
