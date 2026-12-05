# คู่มือตั้งค่า Google Apps Script (ทำครั้งเดียว ~2 นาที)

ไฟล์ข้อมูล `templates.json` และ `workouts.json` อยู่ในโฟลเดอร์ `My Drive / GymRecording` เรียบร้อยแล้ว ขั้นตอนต่อไปคือสร้าง Web App API ส่วนตัวเพื่อเชื่อมหน้าเว็บกับ Google Drive:

## ขั้นตอนที่ 1: สร้างโปรเจกต์ Apps Script
1. เปิด [https://script.google.com](https://script.google.com) (ล็อกอินด้วยบัญชี Google ที่มีโฟลเดอร์ `GymRecording`)
2. กด **New project** และตั้งชื่อโปรเจกต์ว่า `GymRecording API`
3. ลบโค้ดตัวอย่างใน `Code.gs` แล้ววางโค้ดทั้งหมดจากไฟล์ [`gas/Code.gs`](./Code.gs)
4. กด **Save** (ไอคอนแผ่นดิสก์ หรือ `Cmd+S`)

## ขั้นตอนที่ 2: ตั้งค่า Secret Key (`API_KEY`)
1. ไปที่เมนูด้านซ้าย **Project Settings** (ไอคอนฟันเฟือง ⚙)
2. เลื่อนลงไปที่หัวข้อ **Script Properties** → กด **Add script property**
3. กรอก:
   - **Property**: `API_KEY`
   - **Value**: ตั้งรหัสลับยาวๆ ของตัวเอง (เช่น `gym-2026-my-secret-key-9x7k`)
4. กด **Save script properties**

## ขั้นตอนที่ 3: Deploy เป็น Web App
1. กดปุ่ม **Deploy** มุมขวาบน → เลือก **New deployment**
2. กดไอคอนฟันเฟืองข้าง Select type → เลือก **Web app**
3. ตั้งค่า:
   - **Description**: `GymRecording API v1`
   - **Execute as**: **Me** (บัญชีของคุณ)
   - **Who has access**: **Anyone** *(ปลอดภัยเพราะทุกคำสั่งต้องส่ง `API_KEY` ที่ตรงกัน)*
4. กด **Deploy** → กด **Authorize access** เพื่ออนุญาตให้สคริปต์เข้าถึง Google Drive ของคุณเอง
   - หากขึ้นหน้า *Google hasn't verified this app* ให้กด **Advanced** → **Go to GymRecording API (unsafe)** → **Allow**
5. คัดลอก **Web app URL** (ขึ้นต้นด้วย `https://script.google.com/macros/s/.../exec`)

## ขั้นตอนที่ 4: เชื่อมต่อบนหน้าเว็บ GymRecording
1. เปิดหน้าเว็บ GymRecording → กดปุ่ม **⚙** (มุมขวาบน)
2. วาง **Web app URL** และ **API Key** ที่ตั้งไว้
3. กด **Test & Save** → ระบบจะดึง `templates.json` และ `workouts.json` จาก Google Drive มาแคชลงเครื่องและพร้อมใช้งานทันที!
