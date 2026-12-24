export type Lang = "th" | "en";
/** Pick the Thai or the English of a label. */
export type T = (th: string, en: string) => string;

const ERRORS: Record<string, [string, string]> = {
  bad_input: ["ข้อมูลไม่ครบหรือยาวเกินไป", "Something is missing or too long"],
  no_store: ["ยังไม่ได้ต่อฐานข้อมูล Redis", "The Redis database is not connected"],
  rate_limited: ["ใช้งานถี่เกินไป รอสักครู่", "Too many requests. Wait a moment"],
  no_key: ["ยังไม่มี Gemini API key ให้ผู้ดูแลใส่ก่อน", "No Gemini API key yet. The admin adds one"],
  gemini_unpaid: ["key ฟรีใช้กับ log จริงไม่ได้ ใช้ฝึก AI เท่านั้น", "A free key cannot be used on real logs, only for training"],
  cross_site: ["คำขอมาจากเว็บอื่น จึงถูกปฏิเสธ", "Refused, because the request came from another site"],
  not_from_training: ["สอนได้เฉพาะคำที่ได้จากการฝึกเท่านั้น", "Only phrases found in training can be taught"],
  off_topic: ["ตอบเฉพาะเรื่อง Cyber security", "Only cyber security questions are answered"],
  unsafe: ["ไม่ตอบวิธีโจมตี ลองถามวิธีตรวจจับหรือป้องกันแทน", "Attack methods are not answered. Ask how to detect or stop it instead"],
  no_model: ["key นี้ไม่มีรุ่นที่ใช้เขียนได้", "This key has no model that can write"],
  bad_key: ["API key ไม่ถูกต้องหรือไม่มีสิทธิ์", "The API key is invalid or lacks access"],
  timeout: ["Gemini ตอบช้าเกินไป ลองใหม่", "Gemini took too long. Try again"],
  unreachable: ["ติดต่อ Gemini ไม่ได้", "Gemini cannot be reached"],
  too_long: ["คำตอบของ Gemini ยาวเกินไป ลดความยาว log", "Gemini's answer was cut off. Shorten the log"],
  bad_answer: ["คำตอบของ Gemini ไม่ผ่านการตรวจ โน้ตเดิมไม่เปลี่ยน", "Gemini's answer did not pass the check. The note is unchanged"],
  not_saved: ["บันทึกไม่ได้ รายการเต็มหรือโน้ตถูกลบแล้ว", "Not saved. The list is full or the note was deleted"],
  admin_only: ["เฉพาะผู้ดูแล", "Admin only"],
};

export function errorText(code: string, t: T): string {
  const known = ERRORS[code];
  return known ? t(...known) : t("ไม่สำเร็จ ลองใหม่", "That did not work. Try again");
}

/** Call a note route. Throws an Error whose message is the route's code. */
export async function api<R>(path: string, method: "GET" | "POST" | "PUT" | "DELETE", body?: unknown): Promise<R> {
  const res = await fetch(`/api/note/${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "failed");
  return data as R;
}

export const codeOf = (err: unknown) => (err instanceof Error ? err.message : "failed");

export const FIELD =
  "w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm";
