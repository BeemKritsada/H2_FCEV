# รายงานตรวจความพร้อมออฟไลน์ (Offline Readiness Audit)

ตรวจเมื่อ 16 ต.ค. 2026 · เวอร์ชันงานนำเสนอ 1.0.0 · 29 ฉาก (ตาม `src/scenes/scene-config.ts`)

## วิธีตรวจ

1. ตรวจซอร์สหา URL ภายนอก, CDN, `fetch()`, dynamic import, ฟอนต์/รูป/GeoJSON ระยะไกล และโมเดล 3D
2. `npm run audit:offline` สแกนไฟล์ที่ build แล้ว (`build/desktop-app/renderer/`) ทุกไฟล์ ถ้าพบการโหลดทรัพยากรระยะไกล (CSS `url()`/`@import`, `<script|link|img src>`, `fetch("http…")`, `import("http…")`, WebSocket) หรือไฟล์ต้องห้าม (`.env`, `.map`, `.zip`, กุญแจ/ใบรับรอง) จะหยุด build ผลละเอียดอยู่ที่ `release/offline-audit.json`
3. `npm run check:offline` เปิดไฟล์ .exe จริง แอปเองบล็อกทุก request ที่ไม่ใช่ `app://` (webRequest + CSP) แล้วตรวจว่าทุกฉากแสดงผลครบโดยไม่มี request ออกเครือข่ายเลย

## ทรัพยากรหลักของงานนำเสนอ

| ทรัพยากร | ฉากที่ใช้ (id) | ที่อยู่ในซอร์ส | ต้องใช้อินเทอร์เน็ต? | ตำแหน่งในแพ็กเกจออฟไลน์ | ผลทดสอบออฟไลน์ |
|---|---|---|---|---|---|
| ฟอนต์ Inter (latin) | ทุกฉาก | `public/assets/fonts/inter-latin.woff2` (`@font-face` ใน `global.css`) | ไม่ | `app://presentation/assets/fonts/inter-latin.woff2` | ผ่าน: สถานะ `loaded` |
| ฟอนต์ Noto Sans Thai | ทุกฉาก (TH) | `public/assets/fonts/noto-sans-thai.woff2` | ไม่ | `…/assets/fonts/noto-sans-thai.woff2` | ผ่าน: สถานะ `loaded` ภาษาไทยแสดงถูกต้อง |
| รูปรถบรรทุกไฮโดรเจน | scene-opening, scene-closing | `public/assets/images/hydrogen-truck.jpg` | ไม่ | `…/assets/images/hydrogen-truck.jpg` | ผ่าน |
| เส้นขอบประเทศจีน (SVG) | scene-opening | `public/assets/maps/china-outline.svg` | ไม่ | `…/assets/maps/china-outline.svg` | ผ่าน |
| GeoJSON จีน (แผนที่ 3D/ภูมิภาค) | scene-china-scale, scene-infrastructure, scene-heavy-logistics-regions, scene-rail-deployment | `public/assets/maps/china-source.geojson` (import `?raw`) | ไม่ | ฝังใน JS bundle (`china-source-*.js`) | ผ่าน |
| GeoJSON มณฑลจีน 1:50m | scene-regional-map | `public/assets/maps/china-provinces-50m.geojson` (lazy import `?raw`) | ไม่ | ฝังใน chunk `china-provinces-50m-*.js` | ผ่าน |
| รูปรถยนต์/รถบัส/รถบรรทุก FCEV (carousel) | scene-vehicle-deployment ฯลฯ | `public/assets/images/vehicles/*.webp` (ชื่อไฟล์ภาษาไทย) | ไม่ | `…/assets/images/vehicles/…` (ถอด URL-encoding ฝั่ง protocol) | ผ่าน |
| รูปโลจิสติกส์ (ท่าเรือ เหมือง เหล็ก ทางหลวง) | scene-heavy-duty-logistics, scene-truck-performance, scene-regional-map | `public/assets/images/logistics/*.webp` | ไม่ | `…/assets/images/logistics/…` | ผ่าน |
| รูปรถไฟ/รถรางไฮโดรเจน | scene-suburban-train, scene-foshan-tram, scene-tourism-trams, scene-freight-locomotive, scene-mining-locomotives | `public/assets/images/rail/*.webp` | ไม่ | `…/assets/images/rail/…` | ผ่าน |
| รูปรถบรรทุกห้องเย็น FCEV/BEV | scene-cold-chain-comparison, scene-regional-map | `public/assets/images/cold-chain/*.webp` | ไม่ | `…/assets/images/cold-chain/…` | ผ่าน |
| รูปสถานีเติม/หัวจ่าย/รถซีดาน | scene-challenges, scene-industry-advantages, scene-industry-barriers | `public/assets/images/challenges/*.webp` | ไม่ | `…/assets/images/challenges/…` | ผ่าน |
| รูปวิทยากร | scene-closing | `public/assets/images/speaker/thibodee-harnprasert.jpg` | ไม่ | `…/assets/images/speaker/…` | ผ่าน |
| ฉาก 3D (Three.js / R3F) | scene-china-scale, scene-green-hydrogen, scene-equipment-technology, scene-hydrogen-transport | สร้างด้วยโค้ด (procedural) ไม่มีไฟล์ GLB/GLTF/texture | ไม่ | JS chunks (`HydrogenStage`, `LivingChinaMap`, `IndustrialModels`, `LogisticsStage`) | ผ่าน: canvas WebGL แสดงผลทั้ง 4 ฉาก |
| GSAP / ScrollTrigger | ทุกฉาก | npm package | ไม่ | JS bundle `gsap-*.js` | ผ่าน |
| คำแปล TH/EN | ทุกฉาก | `src/content/{en,th}/*.json` | ไม่ | ฝังใน JS bundle | ผ่าน |
| ไอคอน (lucide-react) | ส่วนหัว/ปุ่ม | npm package (SVG ในโค้ด) | ไม่ | JS bundle | ผ่าน |

ไม่พบ: CDN script/stylesheet, Google Fonts หรือฟอนต์ระยะไกล, รูประยะไกล, GeoJSON ระยะไกล, API call, telemetry, ไฟล์วิดีโอ/เสียง (`public/audio`, `public/models`, `public/textures` ว่าง) และ `@react-three/drei` ไม่ได้ถูกใช้ (จึงไม่มี HDR preset ที่โหลดจาก CDN)

## ลิงก์ภายนอกที่เหลือ (ไม่จำเป็นต่อการนำเสนอ)

ลิงก์เหล่านี้เป็น **แหล่งอ้างอิง/เครดิตรูป** ที่ผู้ชมคลิกได้ ไม่ได้ถูกโหลดเพื่อแสดงผล ในแอปออฟไลน์ เมื่อคลิกจะเปิดในเบราว์เซอร์ปกติของเครื่อง (ต้องมีอินเทอร์เน็ต) และแอปจะไม่ออกจากงานนำเสนอ

| ประเภท | ตัวอย่าง | ฉาก |
|---|---|---|
| รายงานต้นทาง | NEA (nea.gov.cn), CEIC, CRRC, Sohu | scene-china-scale, scene-freight-locomotive, scene-mining-locomotives |
| เครดิตรูปภาพ | Wikimedia Commons, thepaper.cn, china.com.cn, ifeng | scene-foshan-tram, scene-tourism-trams, scene-challenges, scene-industry-*, scene-regional-map |
| เครดิตข้อมูลแผนที่ | Natural Earth, GeoNames | scene-infrastructure, scene-heavy-logistics-regions, scene-rail-deployment |
| ข้อความใน library | docs.pmnd.rs, opencollective, react.i18next.com, jcgt.org | ข้อความ error/คอมเมนต์ใน bundle ไม่ถูกเรียก |
| ข้อมูลที่มาของฟอนต์ | `cdn.jsdelivr.net/fontsource/…` ใน `public/assets/manifest.json` | ไฟล์บันทึกที่มา (provenance) ไม่ถูกโหลด ฟอนต์จริงอยู่ในเครื่อง |

## ข้อสรุป

ไม่มีทรัพยากรจำเป็นที่ต้องพึ่งอินเทอร์เน็ต และไม่มี blocker ด้านลิขสิทธิ์/เทคนิคที่ทำให้ bundle ไม่ได้ ทรัพยากรทั้งหมดมาจากไฟล์ชุดเดียวกับเว็บไซต์ (`public/` + `src/`)
