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
