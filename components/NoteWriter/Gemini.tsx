"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api, codeOf, errorText, FIELD, type T } from "./shared";

interface View {
  model: string | null;
  models?: string[];
}

/** Where the admin puts the Gemini API key. The key is never shown again. */
export function Gemini({
  t,
  model,
  onModel,
}: Readonly<{ t: T; model: string | null; onModel: (model: string | null) => void }>) {
  const [key, setKey] = useState("");
  const [paid, setPaid] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async (method: "PUT" | "DELETE", body?: unknown) => {
    setBusy(true);
    setStatus(t("กำลังตรวจ…", "Checking…"));
    try {
      const view = await api<View>("gemini", method, body);
      onModel(view.model);
      setModels(view.models ?? []);
      setKey("");
      setStatus(view.model ? t("Gemini พร้อมใช้", "Gemini is ready") : t("ลบ key แล้ว", "Key deleted"));
    } catch (err) {
      setStatus(errorText(codeOf(err), t));
    }
    setBusy(false);
  };

  return (
    <details className="rounded-lg border border-border bg-card">
      <summary className="cursor-pointer px-4 py-3 font-semibold">
        Gemini API key{model ? ` · ${t("พร้อมใช้", "ready")}` : ""}
      </summary>
      <fieldset disabled={busy} className="max-w-2xl space-y-3 px-4 pb-4">
        <input
          id="gemini-key"
          type="password"
          autoComplete="off"
          className={FIELD}
          value={key}
          aria-label="Gemini API key"
          placeholder={model ? t("ใส่ key ใหม่เพื่อเปลี่ยน", "Enter a new key to replace it") : "API key"}
          onChange={(e) => setKey(e.target.value)}
        />
        <label className="flex items-start gap-3 text-sm">
          <input id="gemini-paid" type="checkbox" className="mt-1 size-4" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
          {t(
            "ยืนยันว่า key นี้อยู่ในโปรเจกต์ที่เปิด Cloud Billing แล้ว ถ้าเป็นแบบฟรี Google นำข้อมูลที่ส่งไปพัฒนาผลิตภัณฑ์และโมเดลได้ จึงไม่ให้ใช้",
            "This key belongs to a project with active Cloud Billing. Google may use what is sent with a free key to improve its products and models, so free keys are not accepted.",
          )}
        </label>
        <div className="flex flex-wrap gap-2">
          <Button size="lg" disabled={!key.trim() || !paid} onClick={() => send("PUT", { key, paid })}>
            {t("บันทึก key", "Save key")}
          </Button>
          {model && (
            <Button size="lg" variant="outline" onClick={() => send("DELETE")}>
              {t("ลบ key", "Delete key")}
            </Button>
          )}
        </div>
        {model && (
          <label className="block space-y-1 text-sm">
            <span>{t("รุ่น", "Model")}</span>
            <select
              id="gemini-model"
              className={FIELD}
              value={model}
              onFocus={() => models.length === 0 && send("PUT", {})}
              onChange={(e) => send("PUT", { model: e.target.value })}
            >
              {[...new Set([model, ...models])].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
        )}
        <p role="status" className="min-h-5 text-sm">{status}</p>
      </fieldset>
    </details>
  );
}
