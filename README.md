# CE Money Tracker Pro (Telegram Mini App — Full-Stack Serverless & PWA)

แอปบันทึกรายรับ-รายจ่าย โอนระหว่างวอลเล็ท รองรับทั้ง **บาท (THB)**, **USDT** และพอร์ตคริปโตหลายเหรียญ แนบสลิป Multimodal (**Gemini 4 Hydrogen**) ซิงก์คลาวด์หลายผู้ให้บริการ (**Vercel Neon Postgres · Base44 · Firebase**) พร้อมแท็บ **ชีวิต (Sovereign Manifest-First Experience)**

## One-Click Deploy to Vercel & Remix Editions
- [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fcallmeboss721-ops%2Fce-money-tracker-pro-v22&env=SESSION_SECRET,AUTH_SECRET,GEMINI_API_KEY,BASE44_APP_ID,BASE44_USER_TOKEN&project-name=ce-money-tracker-pro-remix&repository-name=ce-money-tracker-pro-remix) **One-Click Clone & Deploy Full-Stack App**
- [![Deploy Remix Edition](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fcallmeboss721-ops%2Fce-money-tracker-remix&env=GEMINI_API_KEY,BASE44_APP_ID,BASE44_USER_TOKEN&project-name=ce-money-tracker-remix&repository-name=ce-money-tracker-remix) **Deploy Remix Framework Edition (`@remix-run/react` + `@vercel/remix`)**
- **Live Vercel Production**: https://ce-money-tracker-pro.vercel.app
- **Live Remix Framework Edition**: https://ce-money-tracker-remix.vercel.app
- **Live Base44 Hosted App**: https://ce-money-tracker-pro-4ea46406.base44.app · [Base44 Builder & Entities](https://app.base44.com/apps/6b1e45c28522029e4ea46406)
- **Live Personal CFO AI Agent**: https://ce-cfo-agent.vercel.app

## สถานะการพัฒนา (ครบสมบูรณ์ทุกเฟส)
- ✅ **เฟส 1**: ดีไซน์ Dark Luxury / Velvet Plum + Glassmorphism, เมนูล่าง 5 ช่อง, วอลเล็ทพร้อมโลโก้ทางการครบ 31 แบรนด์ (`logos.json`), หมวดหมู่เริ่มต้นครบชุด, บันทึกรายรับ/รายจ่าย/แนบสลิป (ดูเต็มจอ), งบประมาณ, หน้าบัญชี
- ✅ **เฟส 2**: โอนระหว่างวอลเล็ท (พร้อมค่าธรรมเนียมและโอนข้ามสกุลเงิน), รองรับ **USDT** (ทศนิยมสูงสุด 4 ตำแหน่ง) + ดึง/ตั้งเรท THB/USDT สด, ระบบ **แท็ก (#Tags)** พร้อมกรองและดูรายงานตามแท็ก
- ✅ **เฟส 3**: **รายการประจำ** (รายวัน/สัปดาห์/เดือน/ปี ทำงานอัตโนมัติ), **รายงานและส่งออกขั้นสูง** (กรองช่วงวันที่/วอลเล็ท/แท็ก ส่งออก CSV & JSON), **รหัส PIN 4–6 หลัก** (เข้ารหัส Scrypt + จำกัดการเดาสุ่ม), **ถังขยะกู้คืนข้อมูล + ประวัติการแก้ไข (Audit Log)**
- ✅ **เฟส 4**: **บอทแจ้งเตือน Telegram 24 ชม. (Full-Stack Serverless บน Vercel)** ผูก Webhook + ปุ่มเปิดแอปอัตโนมัติ แจ้งเตือนงบประมาณ แจ้งเตือนรายการประจำ สรุปรายวันผ่าน Vercel Cron (`20:00 น.` เวลาไทย) รองรับคำสั่ง `/summary`, `/in`, `/out` และแกะข้อความแจ้งเตือนธนาคารอัตโนมัติ

## วิธี Deploy แบบ Full-Stack Serverless บน Vercel (แนะนำ)
1. นำเข้ารีโป `callmeboss721-ops/ce-money-tracker-pro` ที่หน้า `https://vercel.com/new`
2. ในหมวด **Environment Variables** บน Vercel ให้ตั้งค่า:
   - `BOT_TOKEN` = โทเคนบอทจาก `@BotFather`
   - `OWNER_TELEGRAM_ID` = *(แนะนำ)* รหัสตัวเลขบัญชี Telegram ของคุณ เพื่อล็อกให้บอทและแอปรับคำสั่งเฉพาะคุณคนเดียว
   - `SESSION_SECRET` = ข้อความสุ่มยาวอย่างน้อย 32 ตัวอักษร
   - *(ตัวเลือกสำหรับเก็บข้อมูลถาวรข้าม Cold Start)* กดเชื่อม **Upstash Redis / Vercel KV** ในแท็บ **Storage** ของโปรเจกต์ Vercel ระบบจะเติม `KV_REST_API_URL` และ `KV_REST_API_TOKEN` ให้อัตโนมัติ
3. กด **Deploy** — เมื่อเปิดแอปครั้งแรก ระบบจะผูก **Telegram Webhook (`/api/telegram/webhook`)** และตั้งปุ่ม **Menu Button (`CE Money`)** บนบอท Telegram ให้อัตโนมัติทันที!

## วิธีรันด้วย Node.js (22+) หรือ Docker
```bash
cp .env.example .env
npm install
npm run build
npm start        # Production server ที่พอร์ต 4173
```

```bash
docker build -t ce-money-tracker-pro .
docker run -d \
  -p 4173:4173 \
  -e BOT_TOKEN="ใส่_BOT_TOKEN_จาก_BotFather" \
  -e BOT_POLLING="true" \
  -e SESSION_SECRET="ใส่_SECRET_สุ่มยาวอย่างน้อย_32_ตัวอักษร" \
  -v ce_money_data:/app/data \
  --name ce-money-tracker \
  ce-money-tracker-pro
```
