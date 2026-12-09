# H2 FCEV ฉบับออฟไลน์สำหรับ Windows — คู่มือ build, release และ deploy

เอกสารนี้สำหรับผู้ดูแลโปรเจกต์ (ผู้ใช้ปลายทางอ่าน `README-TH.txt` ที่อยู่ใน ZIP ซึ่งมาจาก `electron/resources/README-TH.txt`)

## 1. สถาปัตยกรรม

```
src/ + public/  ──(vite build)──►  dist/                          เว็บไซต์ (DirectAdmin) — เหมือนเดิม
       │
       └──(vite build --mode desktop)──► build/desktop-app/renderer/  ┐
electron/main.ts ──(tsc)──────────────►  build/desktop-app/main.js     ├─ electron-builder ─► release/electron-builder/H2-FCEV-Offline.exe
                     (สคริปต์เขียน)        build/desktop-app/package.json ┘                         │
                                                                                                  ▼
                                                          release/H2-FCEV-Offline-Windows.zip + offline-release.json
                                                                                                  │ (npm run stage:offline)
                                                                                                  ▼
                                                          dist/downloads/  ──► อัปโหลดขึ้น public_html/downloads/
```

- เว็บและแพ็กเกจออฟไลน์ใช้ **ซอร์ส React ชุดเดียวกัน** (ฉาก คำแปล สไตล์ รูป แอนิเมชัน) โหมด `desktop` ใช้ base `/` สำหรับ origin `app://presentation/` ส่วนโหมด `offline-browser` ใช้ path แบบ relative สำหรับเปิดไฟล์ HTML โดยตรง ทั้งสองโหมดซ่อนปุ่ม "ดาวน์โหลดออฟไลน์" ด้วย `__OFFLINE_EDITION__`
- Electron เป็นเพียงตัวห่อ: `electron/main.ts` ให้บริการไฟล์ผ่าน custom protocol `app://presentation/` (ไม่ใช้ `file://` และไม่มี HTTP server) จึงรองรับ fetch, dynamic import, ฟอนต์ CSS, GeoJSON และ WebGL ได้ตามปกติ โดยไม่ต้องปิด web security
- แพ็กเกจแอป (`app.asar`) มีเพียง `renderer/`, `main.js`, `package.json` (65 รายการ) ไม่มี `node_modules` เพราะ Vite bundle ทุกอย่างแล้ว สคริปต์ build ตรวจและหยุดทันทีถ้ามีไฟล์อื่นหลุดเข้าไป

### ความปลอดภัยของแอป

| มาตรการ | รายละเอียด |
|---|---|
| Renderer | `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, ไม่มี preload, ปิด DevTools ในตัวที่ pack แล้ว |
| Protocol | ให้บริการเฉพาะไฟล์ใน `renderer/` เท่านั้น ป้องกัน path traversal (`..`, `%2e%2e`, null byte) คืน 404 กรณีอื่น |
| เครือข่าย | `webRequest` ยกเลิกทุก request ที่ไม่ใช่ `app:`/`data:`/`blob:` + CSP `default-src 'self'` ไม่มี telemetry |
| Navigation | ห้ามออกจาก `app://presentation/`, ห้ามเปิดหน้าต่างใหม่, ห้าม webview/download ลิงก์ `http(s)` ที่ผู้ใช้คลิก (แหล่งอ้างอิง) เปิดในเบราว์เซอร์ของระบบ |
| สิทธิ์ | อนุญาตเฉพาะ `fullscreen` |
| Electron fuses | ปิด `RunAsNode`, `NODE_OPTIONS`, `--inspect`; โหลดแอปจาก `app.asar` เท่านั้น; เข้ารหัส cookie |

### หน้าต่างแอป

ชื่อ "H2 FCEV for Logistics in China" · เริ่มต้น 1440×900 · ขั้นต่ำ 1024×720 · ปรับขนาด/ขยายเต็ม/เต็มจอได้ · ไม่มีเมนูบาร์ · ไม่มีหน้าต่าง command prompt · รองรับ High-DPI (Chromium) · เปิดได้ครั้งละหนึ่งหน้าต่าง (single instance) · F11 = ปุ่มเต็มจอของงานนำเสนอ (Esc ออก) ปุ่มลัดเดิมทั้งหมด (ลูกศร, PageUp/Down, Home/End, Esc, +/−/0) ไม่ถูกเปลี่ยน

## 2. ความต้องการของเครื่องที่ใช้ build

- Windows 10/11 x64
- Node.js 24+ และ npm (ตาม `engines` ใน `package.json`)
- อินเทอร์เน็ตตอน build ครั้งแรก: `npm ci`, ดาวน์โหลด Electron runtime (`node_modules/electron/dist`) และเครื่องมือ NSIS/7-Zip ของ electron-builder (เก็บ cache ไว้ใน `%LOCALAPPDATA%\electron-builder\Cache`)
- PowerShell 5.1+ (มีใน Windows) ใช้ `Compress-Archive` สร้าง ZIP

> เครื่อง**ผู้ใช้ปลายทาง**ไม่ต้องมี Node.js, npm หรือ server ใด ๆ

## 3. คำสั่ง

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run build` | build เว็บไซต์ไป `dist/` **เหมือนเดิมทุกประการ** |
| `npm run build:offline` | typecheck → build renderer (mode desktop) → compile `electron/main.ts` → audit ออฟไลน์ → pack เป็น `release/electron-builder/H2-FCEV-Offline.exe` (portable) |
| `npm run release:offline` | `build:offline` + สร้าง `release/H2-FCEV-Offline-Windows.zip` (exe + `README-TH.txt` + `VERSION.txt`) และ `release/offline-release.json` (เวอร์ชัน วันที่ ขนาด SHA-256) ใช้ `-- --skip-build` เพื่อ zip จาก exe ล่าสุด |
| `npm run release:offline-browser` | สร้าง `release/H2-FCEV-Offline-Browser.zip` และ metadata สำหรับเปิดผ่าน Chrome หรือ Edge บนเครื่อง build ที่ใช้ Windows ให้ใช้ PowerShell ส่วน Linux ให้ใช้คำสั่ง `zip` |
| `npm run stage:offline` | คัดลอก ZIP ฉบับ Electron และ metadata ไป `dist/downloads/` หลัง `npm run build` เติม `-- --browser` เพื่อเลือก ZIP ฉบับ Chrome หรือ Edge |
| `npm run audit:offline` | รายงานความพร้อมออฟไลน์ของ renderer ที่ build แล้ว → `release/offline-audit.json` |
| `npm run check:offline` | QA แอปที่ pack แล้วจริง (ค่าเริ่มต้น `win-unpacked`; ระบุ exe อื่นได้: `npm run check:offline -- "path\to\H2-FCEV-Offline.exe"`) |
| `npm run check:web-download` | QA ปุ่มดาวน์โหลดบนเว็บ (สถานะยังไม่เผยแพร่ → เผยแพร่แล้ว) — จะ stage ZIP ลง `dist/downloads/` ให้ด้วย |
| `npm run start:offline` | build แบบไม่ pack แล้วเปิดด้วย Electron สำหรับนักพัฒนา |
| `npm run build:static-offline` | (คำสั่ง `build:offline` เดิม) build เว็บแบบ relative path ไป `dist-offline/` ไม่มีตัวห่อแอป |

บน PowerShell ที่ปิดการรันสคริปต์ ให้ใช้ `npm.cmd` แทน `npm`

### การแยก output (ไม่ชนกับ `dist/`)

- เว็บ: `dist/` (Vite ล้างทุกครั้งที่ build)
- แอป: `build/desktop-app/` (ชั่วคราว) และ `release/` (ผลลัพธ์ถาวร) — ทั้งคู่อยู่ใน `.gitignore`
- ZIP **ไม่เคย**ถูกวางใน `public/` (ไม่อย่างนั้นจะถูก pack เข้าไปในแอปตัวเอง) audit จะหยุด build ถ้าพบ `.zip` ใน renderer
- `npm run build` ล้าง `dist/downloads/` ไปด้วย จึงต้องรัน `stage:offline` ใหม่ทุกครั้งหลัง build เว็บ

## 4. เผยแพร่บน GitHub Pages หรือ DirectAdmin

GitHub Actions สร้าง ZIP ฉบับ Chrome หรือ Edge จาก commit เดียวกับเว็บและนำไปไว้ใน `dist/downloads/` ทุกครั้งที่เผยแพร่จาก `main` เมื่อเลขเวอร์ชันใน `package.json` ยังไม่มีใน GitHub Releases ระบบจะสร้าง release พร้อมแนบ ZIP ของเวอร์ชันนั้น

### เผยแพร่บน DirectAdmin

เซิร์ฟเวอร์ทำหน้าที่แจกไฟล์ ZIP แบบ static เท่านั้น ไม่ต้องมี Node.js/Electron บน DirectAdmin และ **ไม่ deploy อัตโนมัติ**

1. **อัปเดตเวอร์ชัน** แก้ `"version"` ใน `package.json` (เช่น `1.0.0` → `1.1.0`) เว็บและแอปใช้เลขเดียวกัน
2. **build แอปออฟไลน์ + ZIP:** `npm run release:offline`
3. **ทดสอบแอป:** `npm run check:offline` และควรแตก ZIP ไปโฟลเดอร์อื่นแล้วทดสอบตัว portable ด้วย (หัวข้อ 6)
4. **build เว็บ:** `npm run build` (ถ้าโฮสต์อยู่ใน subfolder ให้ตั้ง `APP_BASE_PATH` เหมือนที่ใช้อยู่)
5. **ใส่ไฟล์ดาวน์โหลด:** `npm run stage:offline` → ได้ `dist/downloads/H2-FCEV-Offline-Windows.zip` และ `dist/downloads/offline-release.json`
6. **อัปโหลดเว็บ:** DirectAdmin → File Manager → `domains/<โดเมน>/public_html/` (หรือ subfolder ของงานนำเสนอ) อัปโหลดเนื้อหาใน `dist/` ทั้งหมด (ZIP ~100 MB ถ้า File Manager จำกัดขนาดอัปโหลด ให้ใช้ FTP/SFTP)
7. **ตรวจ URL:** เปิด `https://<โดเมน>/downloads/offline-release.json` ต้องเห็น JSON และ `https://<โดเมน>/downloads/H2-FCEV-Offline-Windows.zip` ต้องเริ่มดาวน์โหลด จากนั้นเปิดเว็บ ปุ่ม "ดาวน์โหลดออฟไลน์" ต้องเป็นลิงก์ (ไม่ใช่สีเทาเส้นประ) และ tooltip แสดงเวอร์ชัน/ขนาด
8. **ออกเวอร์ชันใหม่:** ทำข้อ 1–7 ซ้ำ อัปโหลดทับไฟล์ ZIP และ JSON เดิม (URL คงเดิม ปุ่มต่อท้าย `?v=<version>` เพื่อกัน cache เก่า)

### ปุ่มดาวน์โหลดบนเว็บ

- อยู่ในแถบบนข้าง TH/EN และปุ่มเต็มจอ ("ดาวน์โหลดออฟไลน์" / "Download Offline") จอแคบกว่า 1100px เหลือเป็นไอคอน
- ตอนโหลดหน้า ปุ่มอ่าน `downloads/offline-release.json` และส่ง `HEAD` ไปที่ ZIP **ถ้าไฟล์ใดไม่มี ปุ่มจะเป็นสถานะ "ยังไม่ได้เผยแพร่"** (ไม่ใช่ลิงก์ ไม่มีลิงก์เสีย) จึงอัปโหลดเว็บก่อน ZIP ได้อย่างปลอดภัย
- เปลี่ยน URL ได้ตอน build ด้วย env `VITE_OFFLINE_DOWNLOAD_URL` และ `VITE_OFFLINE_RELEASE_URL` (ค่า relative จะต่อจาก base path ของเว็บ ค่าที่ขึ้นต้นด้วย `/` หรือ `https://` ใช้ตามนั้น ถ้าเป็นโดเมนอื่นต้องเปิด CORS)
- ปุ่มนี้ไม่แสดงในแอปออฟไลน์

## 5. การจัดการเวอร์ชัน

- เลขเวอร์ชันเดียว: `package.json` → `__APP_VERSION__` ในเว็บ, `app.getVersion()` ในแอป, `VERSION.txt`/`README-TH.txt` ใน ZIP, `offline-release.json` บนเว็บ
- แอปออฟไลน์**ไม่อัปเดตตัวเอง** ผู้ใช้ต้องดาวน์โหลด ZIP ใหม่เมื่อเนื้อหาเปลี่ยน (ไม่มี auto-update ในระยะนี้)

## 6. ผลทดสอบ (16 ต.ค. 2026, เครื่อง build Windows 11 Pro 26200)

### เว็บไซต์

| รายการ | ผล |
|---|---|
| `npm run typecheck` | ผ่าน |
| `npm run build` | ผ่าน (output `dist/` เหมือนเดิม + ปุ่มดาวน์โหลด) |
| `check-presentation-shell-browser` (เดิม) | ผ่าน: 29 ฉาก × 2 ภาษา × 3 ขนาดจอ ไม่ล้น, fullscreen, mobile, ไม่มี console error |
| `content:check`, `batch-four/five/eight:check` | ผ่าน |
| ปุ่มดาวน์โหลด (`check-web-download.mjs`) | ผ่าน: ยังไม่ stage → ปุ่ม disabled ไม่ใช่ลิงก์; stage แล้ว → ลิงก์ `/downloads/H2-FCEV-Offline-Windows.zip?v=1.0.0`, HEAD 200, ขนาดตรง metadata, TH/EN, 1920/1440/1366 ส่วนหัวไม่ล้น |
| `npm run lint` | error 1 จุดใน `scripts/check-batch-one.mjs:26` (มีอยู่ก่อนแล้ว ไม่ได้แก้ไฟล์นี้) |
| `batch-one/two/three:check` | ไม่ผ่านตั้งแต่ก่อนงานนี้: ค่า hash ของ `TopNavigation.tsx` ใน baseline ไม่ตรงกับไฟล์ที่ commit แล้ว (ตรวจซ้ำกับไฟล์เดิมก่อนแก้ ได้ผลเดียวกัน) |

### แอปออฟไลน์ (`npm run check:offline`)

ทดสอบทั้ง `win-unpacked` และ **ตัว portable ที่แตกจาก ZIP ไปโฟลเดอร์ชั่วคราว** ผลเหมือนกันทั้งสองตัว:

- เปิดได้โดยไม่มี dev server; ตัว portable เปิดใน ~7 วินาที (รวมคลายไฟล์ครั้งแรก), win-unpacked < 1 วินาที
- ชื่อหน้าต่างถูกต้อง, origin `app://presentation/`, renderer ไม่มี `require`/`process`, ความพยายาม path traversal 5 แบบ (`%2e%2e`, `..%2f`, `..%5c` ฯลฯ) ได้ 404 ทั้งหมด
- บล็อกเครือข่าย: `fetch('https://…')` ถูกปฏิเสธ, การ navigate ออกไปเว็บภายนอกถูกยกเลิก, **ตลอดการทดสอบไม่มี request ออกเครือข่ายแม้แต่รายการเดียว** และไม่มีไฟล์ 404
- 29 ฉาก × TH/EN × 1920×1080 / 1440×900 / 1366×768: รูปทุกภาพ decode สำเร็จ, ไม่มี horizontal overflow, ฟอนต์ Inter และ Noto Sans Thai สถานะ `loaded`
- 3D (WebGL canvas) แสดงผลใน 4 ฉาก: china-scale, green-hydrogen, equipment-technology, hydrogen-transport
- ตัวเลข count-up: นับ 30 ครั้งในการเข้าชมครั้งแรก, สลับภาษา = 0 ครั้ง, กลับมาฉากเดิม = 0 ครั้ง
- คีย์บอร์ด: →, ←, Home, End ถูกต้อง; ปุ่มเต็มจอเข้า/ออกได้ และเปลี่ยนฉากในโหมดเต็มจอได้
- ไม่มี console error
- ภาพหน้าจออยู่ที่ `tmp/offline-qa/`

ข้อจำกัดของการทดสอบ: ทดสอบบนเครื่อง build ซึ่งมี Node.js ติดตั้งอยู่ (แต่แอปไม่ได้ใช้ Node.js ของเครื่อง) ยังไม่ได้ทดสอบบนเครื่อง Windows ใหม่ที่ไม่มี Node.js, บนจอโปรเจกเตอร์จริง, F11 จากคีย์บอร์ดจริง และการคลิกลิงก์อ้างอิงให้เปิดเบราว์เซอร์ (ทดสอบแค่การบล็อก navigation) ขนาดจอทดสอบด้วยการจำลอง viewport ในหน้าต่างแอปจริง

## 7. ปัญหาที่เหลือ / ข้อควรทราบ

1. **ไม่มี code signing:** exe ยังไม่ได้ลงนาม Windows SmartScreen อาจเตือน "Windows protected your PC" แนะนำให้ซื้อใบรับรอง code signing (OV/EV) ก่อนแจกวงกว้าง แล้วตั้งค่า `win.signtoolOptions`/`CSC_LINK` ใน electron-builder ห้ามแนะนำให้ผู้ใช้ปิดระบบความปลอดภัยขององค์กร
2. **ขนาดไฟล์:** ZIP ~100 MB (Electron/Chromium ~95 MB เนื้อหางานนำเสนอ ~15 MB) ตรวจขีดจำกัดอัปโหลดของ DirectAdmin
3. **portable คลายไฟล์ทุกครั้งที่เปิด** ไปที่ `%TEMP%` (5–15 วินาทีบนเครื่องช้า) ถ้าต้องการเปิดทันที ทางเลือกคือแจก ZIP ของโฟลเดอร์ `win-unpacked` แทน (ไฟล์มากกว่าแต่เปิด < 1 วินาที)
4. **3D ต้องใช้ WebGL:** เครื่องที่ไดรเวอร์การ์ดจอเก่ามาก Chromium อาจ fallback เป็น software rendering (ช้า)
5. **ตรวจบนเครื่องสะอาด:** ควรทดสอบ ZIP บน Windows 10 และ 11 ที่ไม่มี Node.js และบนโปรเจกเตอร์จริงก่อนใช้งานจริง
6. **QA scripts** ใช้ Playwright จาก runtime ภายนอกโปรเจกต์ (เหมือนสคริปต์ browser check เดิม) ตั้ง `PLAYWRIGHT_PATH`/`CHROMIUM_PATH` บนเครื่องอื่น
7. **ต้อง build ใหม่ทุกครั้งที่เนื้อหาเปลี่ยน:** แอปออฟไลน์เป็น snapshot ของเนื้อหา ณ วันที่ build งานนี้ไม่ได้แก้เนื้อหา ตัวเลข หรือลำดับฉากใด ๆ
