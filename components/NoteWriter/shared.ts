export type Lang = "th" | "en";
/** Pick the Thai or the English of a label. */
export type T = (th: string, en: string) => string;

const ERRORS: Record<string, [string, string]> = {
  bad_input: ["ข้อมูลไม่ครบหรือยาวเกินไป", "Something is missing or too long"],
  no_store: ["ยังไม่ได้ต่อฐานข้อมูล Redis", "The Redis database is not connected"],
  rate_limited: ["ใช้งานถี่เกินไป รอสักครู่", "Too many requests. Wait a moment"],
  not_saved: ["บันทึกไม่ได้ รายการเต็มหรือโน้ตถูกลบแล้ว", "Not saved. The list is full or the note was deleted"],
  admin_only: ["เฉพาะผู้ดูแล", "Admin only"],
};

export function errorText(code: string, t: T): string {
  const known = ERRORS[code];
  return known ? t(...known) : t("ไม่สำเร็จ ลองใหม่", "That did not work. Try again");
}

/** Call a note route. Throws an Error whose message is the route's code. */
export async function api<R>(path: string, method: "GET" | "POST" | "DELETE", body?: unknown): Promise<R> {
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
