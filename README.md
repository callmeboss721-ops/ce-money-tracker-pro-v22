# CE Money Tracker Pro (Telegram Mini App — Full-Stack Serverless & PWA)

แอปบันทึกรายรับ-รายจ่าย โอนระหว่างวอลเล็ท รองรับทั้ง **บาท (THB)**, **USDT** และพอร์ตคริปโตหลายเหรียญ แนบสลิป Multimodal (**Gemini 4 Hydrogen**) ซิงก์คลาวด์หลายผู้ให้บริการ (**Vercel Neon Postgres · Base44 · Firebase**) พร้อมแท็บ **ชีวิต (Sovereign Manifest-First Experience)**

## One-Click Deploy / Remix on Vercel & Multi-Cloud Live URLs
- [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fcallmeboss721-ops%2Fce-money-tracker-pro-v22&env=SESSION_SECRET,AUTH_SECRET,GEMINI_API_KEY,BASE44_APP_ID,BASE44_USER_TOKEN&project-name=ce-money-tracker-pro-remix&repository-name=ce-money-tracker-pro-remix) **One-Click Clone / Remix Unified Full-Stack App**
- **Live Vercel Production (Unified Main App)**: https://ce-money-tracker-pro.vercel.app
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

## ตัวแปรสภาพแวดล้อมสำหรับ Telegram Bot

แอปเปิดได้ปกติโดยไม่ตั้งค่าบอท แต่ฟีเจอร์บอท (แจ้งเตือน, สรุปรายวัน, `/summary`, `/in`, `/out`, ผูก webhook) จะทำงานก็ต่อเมื่อมี `BOT_TOKEN` — ถ้าไม่มี ระบบจะรายงาน `botConfigured: false` และ endpoint ฝั่งบอทจะตอบ `400`/`503`

| ตัวแปร | จำเป็น | ใช้ทำอะไร | ค่าเริ่มต้น |
| --- | --- | --- | --- |
| `BOT_TOKEN` | ✅ จำเป็นสำหรับบอท | โทเคนจาก `@BotFather` — ใช้ยืนยัน `initData` ของ Mini App (HMAC-SHA256), ส่งข้อความแจ้งเตือน และผูก webhook | — (ว่าง = ปิดบอท) |
| `OWNER_TELEGRAM_ID` | ⭐ แนะนำ | ไอดีตัวเลขบัญชี Telegram ของคุณ ล็อกคำสั่งบอทและคำขอ API ให้เฉพาะเจ้าของ | — (ว่าง = ไม่ล็อก) |
| `PUBLIC_APP_URL` | ✅ เมื่อรันเอง (Docker/VPS) | โดเมนสาธารณะแบบ `https://…` ใช้สร้าง URL `…/api/telegram/webhook` และปุ่มเมนูของบอท (ไม่ต้องมี `/` ปิดท้าย) | ใช้ `VERCEL_PROJECT_PRODUCTION_URL` แล้วจึง `VERCEL_URL` ถ้าว่าง |
| `WEBHOOK_SECRET` | ไม่บังคับ | ส่งเป็น `secret_token` ให้ Telegram แนบมากับทุก webhook call | ถ้าว่าง ระบบสร้างจาก HMAC ของ `BOT_TOKEN` |
| `BOT_POLLING` | ไม่บังคับ | `true` = ใช้ long-polling `getUpdates` แทน webhook (เหมาะกับเครื่อง dev ที่ไม่มีโดเมนสาธารณะ) | `false` |
| `TELEGRAM_API_ROOT` | ไม่บังคับ | เปลี่ยน base URL ของ Telegram API (ใช้กับ proxy/mirror) | `https://api.telegram.org` |
| `CRON_SECRET` | ไม่บังคับ | ถ้าตั้งไว้ ต้องส่ง `Authorization: Bearer <CRON_SECRET>` ถึงจะเรียก `/api/cron/daily` (รายการประจำ + สรุปรายวัน 20:00 น.) ได้ | — (ไม่ตั้ง = เปิดให้เรียกได้) |
| `SESSION_SECRET` | ✅ จำเป็นบน production | ใช้เซ็น session token; ถ้าไม่มีจะ fallback ไปที่ `BOT_TOKEN` เฉพาะตอน dev | — |
| `INIT_DATA_MAX_AGE_SEC` | ไม่บังคับ | อายุสูงสุดของ `initData` ที่ยอมรับ (กัน replay) | `86400` (24 ชม.) |

ขั้นตอนผูกบอท:

1. สร้างบอทกับ `@BotFather` แล้วเอาโทเคนมาใส่ `BOT_TOKEN`
2. ตั้ง `PUBLIC_APP_URL` เป็นโดเมน **https** จริง (บน Vercel ไม่ต้องตั้ง เพราะอ่านจาก `VERCEL_PROJECT_PRODUCTION_URL`)
3. เริ่มเซิร์ฟเวอร์และเปิดแอป — ระบบจะเรียก `setWebhook` และตั้ง Menu Button (`CE Money`) ให้เอง; เรียกซ้ำได้ด้วย `POST /api/bot/setup-webhook`
4. ตรวจผลที่ `GET /api/health` หรือ `GET /api/bot/status` (`botConfigured`, `botUsername`, `webhookUrl`, `pendingUpdateCount`)
5. ทดสอบส่งข้อความเข้าการแชทของคุณได้ที่ `POST /api/bot/test`

> Telegram รับ webhook เฉพาะ **https** เท่านั้น — เครื่อง dev ที่ไม่มีโดเมนสาธารณะให้ใช้ `BOT_POLLING=true` แทน

## การตั้งค่าฐานข้อมูล SQLite (Persistence Layer)

ข้อมูลทั้งหมด (ผู้ใช้, วอลเล็ท, หมวดหมู่, รายการ, สลิป, งบ, รายการประจำ, งานในแท็บชีวิต) เก็บในไฟล์ SQLite ไฟล์เดียว ผ่านโมดูล `node:sqlite` ที่มากับ Node — ไม่ต้องติดตั้งฐานข้อมูลแยก

- **เวอร์ชัน Node**: ต้องมี `node:sqlite` (Node ≥ 22.5 — อิมเมจในรีโปใช้ `node:22-slim`) — Node 22 รุ่นใหม่และ 23.4 ขึ้นไปเรียกใช้ได้เลยโดยไม่ต้องมีแฟล็ก แต่จะขึ้น `ExperimentalWarning` ซึ่งไม่กระทบการทำงาน; ถ้าเจอ error `ERR_UNKNOWN_BUILTIN_MODULE` ให้เริ่มเซิร์ฟเวอร์ด้วย `NODE_OPTIONS=--experimental-sqlite`
- **ตำแหน่งไฟล์**: `${DATA_DIR}/ce-money-tracker.sqlite` พร้อมไฟล์ `-wal` / `-shm` และโฟลเดอร์ `${DATA_DIR}/slips/` สำหรับเก็บรูปสลิป (ฐานข้อมูลเก็บแค่ `rel_path`)
- **ค่าเริ่มต้นของ `DATA_DIR`**: `./data` บนเครื่องตัวเอง และ `/tmp/ce-money-tracker-data` เมื่อรันบน Vercel — `/tmp` เป็นพื้นที่ชั่วคราว ข้อมูลจะหายเมื่อ cold start
- **สร้างเองอัตโนมัติ**: ตอนบูตจะสร้างโฟลเดอร์และตาราง (`CREATE TABLE IF NOT EXISTS`) พร้อมอัปเดตคอลัมน์ใหม่แบบเพิ่มอย่างเดียว (`ALTER TABLE … ADD COLUMN` เฉพาะคอลัมน์ที่ยังไม่มี) ไม่ลบหรือเขียนทับข้อมูลเดิม
- **โหมดฐานข้อมูล**: เปิด `PRAGMA journal_mode = WAL` และ `PRAGMA foreign_keys = ON` ทุกครั้งที่บูต

```bash
# เครื่องตัวเอง — ฐานข้อมูลจะอยู่ที่ ./data/ce-money-tracker.sqlite
DATA_DIR=./data npm start

# Docker — ต้องผูกโวลุ่มไว้ที่ DATA_DIR ไม่งั้นข้อมูลหายเมื่อลบคอนเทนเนอร์
docker run -d -p 4173:4173 \
  -v ce_money_data:/app/data -e DATA_DIR=/app/data \
  --name ce-money-tracker ce-money-tracker-pro
```

- **บน Vercel**: ต้องเก็บข้อมูลถาวรนอก `/tmp` โดยใช้คลาวด์มิเรอร์ — ตั้ง `DATABASE_URL` (Neon Postgres) หรือ `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (หรือ `KV_REST_API_URL` + `KV_REST_API_TOKEN`) และเลือกชื่อคีย์ที่เก็บ state ด้วย `CLOUD_STATE_KEY` (ค่าเริ่มต้น `ce_money_tracker_pro_db_v1`); ฝั่งเครื่องตัวเองใช้ `ENABLE_LOCAL_CLOUD_SYNC=true` เพื่อเปิดมิเรอร์ด้วย
- **สำรอง / กู้คืน**: หยุดเซิร์ฟเวอร์ก่อน แล้วคัดลอกไฟล์ `.sqlite` (รวม `-wal`) หรือใช้ `sqlite3 ce-money-tracker.sqlite ".backup backup.sqlite"`; กู้คืนให้วางไฟล์กลับที่ `${DATA_DIR}` ก่อนบูตครั้งถัดไป
- **ตรวจสุขภาพ**: `GET /api/health` รายงาน `ok`, `cloudStorage`, `botConfigured`, `webhookUrl` (ไม่มีข้อมูลลับ)
