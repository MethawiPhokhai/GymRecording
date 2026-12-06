# คู่มือเชื่อมต่อ Intervals.icu (ฟรี 100% — ดึง Running / Cycling / Swimming / Hiking จาก Garmin)

เมื่อพร้อมใช้งาน สามารถตั้งค่าครั้งเดียว (~3 นาที) เพื่อให้ Google Apps Script ดึงข้อมูลคาร์ดิโอ (**Running, Cycling, Swimming, Hiking**) จาก **Intervals.icu** เข้า `workouts.json` บน Google Drive อัตโนมัติ โดย **ข้าม Weight Training** เพื่อยึดข้อมูลเวทจากหน้าเว็บ GymRecording 100% ครับ

## ขั้นตอนที่ 1: เชื่อม Garmin กับ Intervals.icu (ฟรี)
1. สมัครใช้งานฟรีที่ [https://intervals.icu](https://intervals.icu)
2. ไปที่ **Settings → Connections** → ในกล่อง **`connect powered by Garmin`** ติ๊ก **Download activities** และกด **IMPORT ALL GARMIN DATA** *(แนะนำให้ต่อ Garmin โดยตรง อย่าดึงผ่าน Strava เพราะกฎ Strava API ห้ามส่งต่อข้อมูลผ่าน API)*
3. ไปที่แท็บ **SETTINGS** → เลื่อนลงไปที่หัวข้อ **Developer Settings** → กดสร้าง **API Key** แล้วคัดลอกเก็บไว้

## ขั้นตอนที่ 2: เพิ่มไฟล์ `IntervalsSync.gs` ใน Google Apps Script
1. เปิดโปรเจกต์ `GymRecording API` เดิมบน [https://script.google.com](https://script.google.com)
2. อัปเดตโค้ดใน `Code.gs` ให้ตรงกับ [`gas/Code.gs`](./Code.gs) ล่าสุด (มี `action === 'syncIntervals'`)
3. กดปุ่ม **+** ข้างเมนู Files → เลือก **Script** → ตั้งชื่อว่า `IntervalsSync`
4. วางโค้ดทั้งหมดจาก [`gas/IntervalsSync.gs`](./IntervalsSync.gs) แล้วกด **Save**

## ขั้นตอนที่ 3: ใส่ `INTERVALS_API_KEY` ใน Script Properties
1. ไปที่ **Project Settings (⚙)** → **Script Properties** → **Add script property**
2. เพิ่ม Property:
   - **Property**: `INTERVALS_API_KEY`
   - **Value**: API Key ที่คัดลอกมาจาก Intervals.icu
   - *(ไม่บังคับ)* `INTERVALS_ATHLETE_ID`: เว้นไว้ได้ (ระบบใช้ `0` = บัญชีของคุณอัตโนมัติ)
3. กด **Save script properties**

## ขั้นตอนที่ 4: อัปเดต Deployment (เพื่อให้ปุ่ม Sync บนเว็บเรียกได้)
1. กด **Deploy** → **Manage deployments** → กดไอคอนดินสอ (Edit) ที่ Web App เดิม
2. ตรง Version เลือก **New version** → กด **Deploy** *(URL เดิมยังใช้ได้เหมือนเดิม ไม่ต้องแก้บนหน้าเว็บ!)*

## ขั้นตอนที่ 5: (ไม่บังคับ) ตั้ง Auto-Sync อัตโนมัติทุกวัน
1. ใน Apps Script ไปที่เมนูซ้าย **Triggers** (ไอคอนนาฬิกา ⏰) → กด **+ Add Trigger**
2. ตั้งค่า:
   - Function to run: **`scheduledIntervalsSync`**
   - Event source: **Time-driven**
   - Type: **Hour timer** (เช่น Every 6 hours) หรือ **Day timer** (เช่น 10pm–11pm)
3. กด **Save** → หลังจากนี้วิ่งเสร็จข้อมูลจะไหลเข้า `workouts.json` บน Google Drive เองโดยอัตโนมัติ และระบบจะกันซ้ำกับข้อมูลเก่าให้อัตโนมัติครับ
