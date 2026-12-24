# Workflow ทั้งเว็บ CHECK / Whole-site workflow

## 1. ภาพรวม / Overview

```mermaid
flowchart LR
  U["ผู้ใช้<br/>User"] --> G["ประตูเข้า: ต้องเข้าสู่ระบบ<br/>Gate: sign-in required"]
  G --> P["ตรวจแบบ Passive<br/>Passive check"]
  G --> S["สแกนจริงแบบ Active<br/>Active scan"]
  G --> N["เขียน Analyst note<br/>Write an analyst note"]
  G --> Q["ถามตอบ Cyber<br/>Cyber Q&A"]
  G --> B["สมอง AI<br/>AI brain"]
  G --> A["หน้าผู้ดูแล<br/>Admin page"]
  P --> T["แหล่งข่าวกรองภายนอก<br/>Outside intel sources"]
  S --> X["urlscan + Cloudflare"]
  K[("ความรู้ AI ใน git<br/>AI knowledge in git")] --> N
  K --> Q
  K --> B
  P --> R[("Redis: แคช ประวัติ สิทธิ์ โน้ต<br/>cache, history, access, notes")]
  S --> R
  N --> R
  A --> R
```

## 2. เข้าสู่ระบบ / Sign in

```mermaid
flowchart TD
  A["เปิดเว็บ<br/>Open the site"] --> B{"เข้าสู่ระบบแล้ว?<br/>Signed in?"}
  B -- "ใช่ / yes" --> Z["ใช้งานได้<br/>Use the site"]
  B -- "ไม่ / no" --> C{"วิธีเข้า<br/>How?"}
  C -- "Gmail" --> D{"ผู้ดูแลอนุมัติแล้ว?<br/>Approved?"}
  C -- "รหัสผู้ดูแล / admin password" --> E{"รหัสถูก และไม่เกินจำนวนครั้ง?<br/>Right, and under the limit?"}
  D -- "ใช่ / yes" --> Z
  D -- "ไม่ / no" --> F["กดขอสิทธิ์<br/>Press request access"]
  F --> G["ส่งอีเมลถึงผู้ดูแล<br/>Email to the admin"]
  G --> H{"ผู้ดูแลตัดสิน<br/>Admin decides"}
  H -- "อนุมัติ / approve" --> D
  H -- "ปฏิเสธ / reject" --> X["เข้าไม่ได้<br/>No access"]
  E -- "ใช่ / yes" --> Z
  E -- "ไม่ / no" --> X
```

## 3. ตรวจ IOC แบบ Passive / Passive IOC check

```mermaid
flowchart TD
  A["วาง IP โดเมน หรือ hash<br/>Paste an IP, domain or hash"] --> B["แก้รูปแบบ เช่น evil[.]com และแยกชนิด<br/>Undo defanging, detect the kind"]
  B --> C{"ถูกต้อง และไม่ใช่ IP ภายใน?<br/>Valid, and not internal?"}
  C -- "ไม่ / no" --> X["ไม่ตรวจ<br/>Refused"]
  C -- "ใช่ / yes" --> D{"มีผลในแคช?<br/>Cached?"}
  D -- "มี / yes" --> R["หน้าผลตรวจ<br/>Result page"]
  D -- "ไม่มี / no" --> E["ถามทุกแหล่งพร้อมกัน<br/>Ask every source at once"]
  E --> F["แสดงผลทีละแหล่ง<br/>Show each as it answers"]
  F --> G["รวมเป็นคะแนน 0-100 และผลตัดสิน<br/>One 0-100 score and verdict"]
  G --> H[("เก็บแคชและประวัติ<br/>Save cache and history")]
  H --> R
```

## 4. สแกนแบบ Active / Active scan

```mermaid
flowchart TD
  A["วางเป้าหมายในหน้า Scan<br/>Paste a target on Scan"] --> B{"รูปแบบสแกนได้?<br/>Can it be scanned?"}
  B -- "ไม่ / no" --> X["ไม่สแกน<br/>Refused"]
  B -- "ใช่ / yes" --> C["ส่งให้ urlscan และ Cloudflare เปิดดูจริง<br/>urlscan and Cloudflare really visit it"]
  C --> D["เว็บถามผลเป็นระยะ<br/>The page polls for results"]
  D --> E{"เสร็จ?<br/>Finished?"}
  E -- "ยัง / not yet" --> D
  E -- "เสร็จ / yes" --> F["ภาพหน้าจอ สัญญาณอันตราย และผล<br/>Screenshots, red flags and results"]
```

## 5. เขียน Analyst note / Write an analyst note

```mermaid
flowchart TD
  A["วาง log<br/>Paste a log"] --> B["AI อ่านในเบราว์เซอร์ ไม่ส่งออก<br/>AI reads it in the browser, nothing is sent"]
  B --> C["ซ่อน IP ภายใน ผู้ใช้ รหัสผ่าน<br/>Hide internal IPs, users, passwords"]
  C --> D["เทียบกับความรู้และคำสั่งของทีม<br/>Match with knowledge and team rules"]
  D --> E["โน้ตไทยและอังกฤษ<br/>Note in Thai and English"]
  E --> F{"ผู้ใช้เลือก<br/>User chooses"}
  F -- "ตรวจ IOC / check IOCs" --> G["ส่งเฉพาะ IP ภายนอก โดเมน hash<br/>Only public IPs, domains, hashes"]
  F -- "Gemini" --> H["ใช้ได้เฉพาะ key แบบจ่ายเงิน<br/>Billed key only"]
  F -- "บันทึก / save" --> I[("โน้ตส่วนตัว ไม่ใช้เทรน<br/>Private, never used for training")]
  G --> J["คนตรวจกับ log จริงก่อนใช้<br/>A person checks it against the real log"]
  H --> J
  E --> J
```

## 6. AI เรียนรู้ / How the AI learns

```mermaid
flowchart TD
  A["Claude, GPT หรือคน แก้ความรู้ใน git<br/>Claude, GPT or a person edits knowledge in git"] --> B["Pull request + ข้อสอบ<br/>Pull request + exam"]
  B --> C{"ผ่าน?<br/>Pass?"}
  C -- "ไม่ / no" --> A
  C -- "ใช่ / yes" --> D["เจ้าของอนุมัติ<br/>Owner approves"]
  D --> E["AI เก่งขึ้นบนเว็บ<br/>Better AI on the site"]
  G["ผู้ดูแลกดฝึก<br/>Admin starts training"] --> H["Gemini แต่งตัวอย่างสมมติ<br/>Gemini makes up examples"]
  H --> I["AI ตรวจคำที่เสนอ<br/>The AI checks each phrase"]
  I --> J{"ผู้ดูแลรับ?<br/>Admin accepts?"}
  J -- "ใช่ / yes" --> E
  J -- "ไม่ / no" --> K["ทิ้ง<br/>Dropped"]
```

## 7. ขึ้นเว็บ / Going live

```mermaid
flowchart LR
  A["แก้โค้ดใน branch<br/>Change on a branch"] --> B["Pull request"]
  B --> C["CI: ชนิดข้อมูล lint test build และ Sonar<br/>CI: types, lint, tests, build, Sonar"]
  C --> D{"ผ่าน และเจ้าของอนุมัติ?<br/>Green, and owner approves?"}
  D -- "ใช่ / yes" --> E["รวมเข้า main<br/>Merge to main"]
  D -- "ไม่ / no" --> A
  E --> F["Vercel ขึ้นเว็บเอง<br/>Vercel deploys by itself"]
```
