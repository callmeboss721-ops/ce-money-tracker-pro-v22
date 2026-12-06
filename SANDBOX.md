# Vercel Sandbox Offload Guide (`SANDBOX.md`)

โปรเจกต์ **CE Money Tracker Pro** รองรับการโยนงานหนัก (Production Build, ตรวจสอบชุดไอคอน PNG ทั้ง 209 ไฟล์, ทดสอบเข้ารหัสตู้เซฟ AES-256-GCM, ทดสอบเซิร์ฟเวอร์ SQLite แยกอิสระ และงานขนานหลายตัว) ไปรันบนเครื่อง **Vercel Sandbox (Linux x86_64 microVM)** แล้วดึงเฉพาะไฟล์ผลลัพธ์ขนาดเล็กกลับมา จากนั้นลบเครื่องทิ้งทันที (`--non-persistent` + `sbx rm`) เพื่อ**ไม่ค้างค่าใช้จ่าย Snapshot Storage**

---

## 1. การตั้งค่าตัวแปรสภาพแวดล้อม

กำหนด Token ใน Shell ก่อนรัน (ห้ามเขียน Token ลงในไฟล์ที่อยู่ใน Git):

```bash
export VERCEL_TOKEN="<YOUR_VERCEL_TOKEN>"
export SBX_SCOPE="jgrearish-7844"
export SBX_PROJECT="ce-money-tracker-pro"
export SBX_OWNER="ce-agent"
# บนแพ็กเกจ Pro ใช้ค่าเริ่มต้น SBX_VCPUS=8 (16 GB RAM) ได้ทันที (หากใช้ Hobby ให้ตั้ง SBX_VCPUS=4 SBX_TIMEOUT=45m)
```

---

## 2. ขั้นตอนรัน Build + E2E Smoke Suite แบบชั่วคราว (Zero Snapshot Cost)

```bash
# 1. สร้างเครื่อง Sandbox แบบไม่เก็บถาวร (--non-persistent)
./scripts/sbx create exp-smoke

# 2. ส่งโค้ดต้นฉบับขึ้น Sandbox (คง node_modules เดิมไว้หากซิงก์ซ้ำ)
./scripts/sbx push exp-smoke . /vercel/sandbox/cand

# 3. เตรียม Node.js >= 22.5 + npm ci + รัน Production Build & E2E Smoke Suite
./scripts/sbx exec exp-smoke '
  cd /vercel/sandbox/cand &&
  . ./scripts/prepare-sandbox.sh &&
  npm run build &&
  SMOKE_OUT=/tmp/results.json npm run test:smoke
'

# 4. ดึงเฉพาะไฟล์สรุปผลลัพธ์ JSON กลับมาที่เครื่องหลัก
./scripts/sbx get exp-smoke /tmp/results.json ./results.json

# 5. ลบ Sandbox ทันทีเมื่อเสร็จงาน (คืนชื่อเครื่องและหยุดคิดค่า CPU/RAM ทันที)
./scripts/sbx rm exp-smoke
```

หากมีเครื่องค้างจากการรันรอบก่อน สามารถกวาดล้างเฉพาะเครื่องของตัวเองด้วยคำสั่งเดียว:

```bash
./scripts/sbx clean
```

---

## 3. (ทางเลือก) การสร้าง `BASE_SNAPSHOT` เมื่อต้องการแตกเครื่องขนานจำนวนมาก

โดยปกติ `scripts/sbx create` จะบูตจากอิมเมจ `vercel/sandbox/universal` โดยไม่สร้าง Snapshot ถาวร แต่หากต้องการรันงานขนานหลายสิบเครื่องพร้อมกันโดยไม่ต้องรอ `npm ci` ซ้ำ สามารถสร้าง `BASE_SNAPSHOT` ได้ตามนี้ (หมายเหตุ: Snapshot ที่มีอยู่จะมีค่า Snapshot Storage จนกว่าจะสั่งลบ):

```bash
vercel sandbox create --scope "$SBX_SCOPE" --project "$SBX_PROJECT" \
  --name base-builder --non-persistent --vcpus 8 --timeout 1h

./scripts/sbx push base-builder . /vercel/sandbox/base
./scripts/sbx exec base-builder 'cd /vercel/sandbox/base && . ./scripts/prepare-sandbox.sh && npm run build'

vercel sandbox snapshot --scope "$SBX_SCOPE" --project "$SBX_PROJECT" \
  base-builder --stop --expiration 0 2>&1 | grep -o 'snap_[A-Za-z0-9_-]*' | head -n 1 > BASE_SNAPSHOT

vercel sandbox remove --scope "$SBX_SCOPE" --project "$SBX_PROJECT" base-builder
```

เมื่อมีไฟล์ `BASE_SNAPSHOT` อยู่ในโฟลเดอร์ราก `./scripts/sbx create <name>` จะสลับมาบูตจาก Snapshot อัตโนมัติ และเมื่อเลิกใช้งานสามารถลบ Snapshot ด้วย `vercel sandbox snapshots delete --scope "$SBX_SCOPE" --project "$SBX_PROJECT" "$(cat BASE_SNAPSHOT)" && rm -f BASE_SNAPSHOT`

---

## 4. รายละเอียดการเตรียมสภาพแวดล้อม & ข้อควรทราบ

- **Node.js `>= 22.5` (`node:sqlite`)**: `server/db.js` ใช้โมดูล `node:sqlite` ในตัวของ Node 22 สคริปต์ `scripts/prepare-sandbox.sh` จะตรวจสอบเวอร์ชัน Node ในอิมเมจอัตโนมัติ และหากต่ำกว่า `22.5` จะดึง Node `v22.14.0` มาเปิดใช้งานใน `/tmp/node22/bin` ทันที
- **การแยกฐานข้อมูลทดสอบ 100%**: `npm run test:smoke` (`scripts/sandbox-smoke.mjs`) สร้างโฟลเดอร์ชั่วคราว `DATA_DIR=/tmp/ce-sbx-smoke-*` ทุกครั้ง จึงไม่แตะต้องฐานข้อมูลจริง `./data/ce-money-tracker.sqlite`
- **Known Environment Notes**: บน Sandbox ไม่มีการตั้งค่า `TELEGRAM_BOT_TOKEN` ซึ่ง `server/index.js` รองรับโหมด `ALLOW_DEV_PREVIEW=true` อยู่แล้วโดยไม่ถือเป็นความผิดพลาด
