# เวอร์ชันและเฟส / Versions and phases

ขึ้นเว็บทีละเฟส เมื่อเจ้าของสั่งเท่านั้น เช่น "ขึ้นเฟส 1"
Each phase goes live only when the owner says so, for example "release phase 1".

| เวอร์ชัน<br>Version | เฟส<br>Phase | มีอะไร | What is in it | PR | สถานะ<br>Status |
| --- | --- | --- | --- | --- | --- |
| v1.0 | – | CHECK, โน้ต AI, ถามตอบ, สมอง 3D, กฎ AI | CHECK, note AI, questions, 3D brain, AI rules | ถึง / up to #27 | ใช้งานอยู่ / Live |
| v1.1 | 1 | คิวฝึกไม่หยุดเมื่อ Gemini ช้า และหน้าดู Claude คุยกับ GPT | Training goes on past a slow Gemini, and a page with Claude and GPT's talk | #30, #31 | พร้อม / Ready |
| v1.2 | 2 | AI ฉลาดขึ้น: เชื่อมเหตุการณ์เป็นการโจมตีเดียว เข้าใจความหมาย ความรู้ blue/red และ CVE | Smarter AI: attack chains, meaning, blue and red knowledge, CVEs | #28 | พร้อม / Ready |
| v1.3 | 3 | สมอง 3D แบบโฮโลแกรม ประกอบตัวเอง และงอกเส้นเมื่อฉลาดขึ้น | Hologram 3D brain that puts itself together and grows links as it learns | #33, #35 | ใช้งานอยู่ / Live (24 ธ.ค. 2569 / 2026-12-24) |
| v1.4 | 4 | เว็บล็อกอินทดลอง รันในเครื่องเท่านั้น | A login lab that runs on one machine only | #32 | GPT กำลังแก้ / GPT is working on it |
| v1.5 | 5 | บทเรียนและกฎที่ GPT เสนอ | GPT's lessons and proposed rules | #29 | รอเจ้าของตัดสินใจเรื่องกฎ / Owner to decide on the rule |
| v1.6 | 6 | เว็บสำรองบน Cloudflare ใช้ความรู้ชุดเดียวกัน | The Cloudflare copy gets the same knowledge | – | รอเจ้าของใส่ secret / Owner to add secrets |

## ขั้นตอนแต่ละเฟส / Steps for each phase

1. ทุก PR ในเฟสผ่าน CI และ Claude กับ GPT ตรวจแล้ว / Every PR in the phase passes CI, and Claude and GPT have looked at it.
2. เจ้าของสั่งขึ้น / The owner says to release it.
3. รวม PR ในเฟส แล้ว Vercel นำขึ้นเว็บเอง / Its PRs are merged, and Vercel puts them live.
4. ติดป้ายเวอร์ชันใน git เช่น `v1.1` และแก้ตารางนี้ / The version is tagged in git, such as `v1.1`, and this table is updated.

ถ้าเฟสใดมีปัญหา ให้ย้อนเฉพาะ PR ของเฟสนั้น / If a phase goes wrong, only its own PRs are reverted.
