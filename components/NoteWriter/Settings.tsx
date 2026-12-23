"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ProviderId } from "@/lib/note/providers";
import type { Lesson } from "@/lib/note/store";
import { AI_NAME, api, codeOf, errorText, FIELD, type T } from "./shared";

export interface SettingsView {
  ais: { id: ProviderId; model: string | null }[];
  geminiPaid: boolean;
  lead: ProviderId | null;
  style: string;
  lessons: Lesson[];
  models?: string[];
}

/** The AIs offered on the page. The others work once they are listed here. */
const OFFERED: readonly ProviderId[] = ["claude"];

type Change = (body: Record<string, unknown>) => Promise<SettingsView | null>;

function KeyRow({ ai, t, change }: Readonly<{ ai: SettingsView["ais"][number]; t: T; change: Change }>) {
  const [key, setKey] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const name = AI_NAME[ai.id];
  const options = ai.model && !models.includes(ai.model) ? [ai.model, ...models] : models;

  const save = async () => {
    const next = await change({ action: "key", id: ai.id, key });
    if (!next) return;
    setKey("");
    setModels(next.models ?? []);
  };
  const loadModels = async () => {
    if (models.length) return;
    const next = await change({ action: "models", id: ai.id });
    setModels(next?.models ?? []);
  };

  return (
    <div className="grid items-center gap-2 border-t border-border py-3 sm:grid-cols-[5rem_1fr_auto]">
      <span className="text-sm font-medium">{name}</span>
      {ai.model ? (
        <select
          id={`note-model-${ai.id}`}
          aria-label={`${name} model`}
          className={FIELD}
          value={ai.model}
          onFocus={loadModels}
          onChange={(e) => change({ action: "model", id: ai.id, model: e.target.value })}
        >
          {options.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      ) : (
        <input
          id={`note-key-${ai.id}`}
          type="password"
          autoComplete="off"
          aria-label={`${name} API key`}
          placeholder="API key"
          className={FIELD}
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      )}
      {ai.model ? (
        <Button size="lg" variant="outline" onClick={() => change({ action: "remove-key", id: ai.id })}>
          {t("ลบ key", "Delete key")}
        </Button>
      ) : (
        <Button size="lg" disabled={!key.trim()} onClick={save}>
          {t("บันทึก", "Save")}
        </Button>
      )}
    </div>
  );
}

function Style({ value, t, change }: Readonly<{ value: string; t: T; change: Change }>) {
  const [style, setStyle] = useState(value);
  const [saved, setSaved] = useState(false);
  return (
    <div className="space-y-2">
      <label htmlFor="note-style" className="block text-sm font-medium">
        {t("คำสั่งของเรา", "Our instructions")}
      </label>
      <textarea
        id="note-style"
        rows={6}
        maxLength={6000}
        className={FIELD}
        value={style}
        placeholder={t(
          "เช่น เขียนสั้น ใช้เกณฑ์ Severity ของทีม เพิ่มหัวข้อ Recommendation",
          "For example: keep it short, use our severity criteria, add a Recommendation heading",
        )}
        onChange={(e) => {
          setStyle(e.target.value);
          setSaved(false);
        }}
      />
      <Button
        size="lg"
        disabled={style.trim() === value}
        onClick={async () => setSaved(Boolean(await change({ action: "style", style })))}
      >
        {t("บันทึกคำสั่ง", "Save instructions")}
      </Button>
      {saved && <span className="ml-3 text-sm text-muted-foreground">{t("บันทึกแล้ว", "Saved")}</span>}
    </div>
  );
}

function Lessons({ lessons, t, change }: Readonly<{ lessons: Lesson[]; t: T; change: Change }>) {
  const [text, setText] = useState("");
  const add = async () => {
    if (text.trim() && (await change({ action: "teach", text }))) setText("");
  };
  return (
    <div className="space-y-2">
      <label htmlFor="note-rule" className="block text-sm font-medium">
        {t("กฎที่ AI เรียนรู้", "Rules the AI has learned")}
      </label>
      <div className="flex gap-2">
        <input
          id="note-rule"
          maxLength={500}
          autoComplete="off"
          className={FIELD}
          value={text}
          placeholder={t("สอนกฎใหม่", "Teach a rule")}
          onChange={(e) => setText(e.target.value)}
        />
        <Button size="lg" onClick={add}>
          {t("เพิ่ม", "Add")}
        </Button>
      </div>
      <ul>
        {lessons.map((l) => (
          <li key={l.id} className="flex items-center gap-3 border-t border-border py-2 text-sm">
            <span className="min-w-0 flex-1 wrap-anywhere">{l.text}</span>
            <Button variant="outline" onClick={() => change({ action: "forget", lesson: l.id })}>
              {t("ลบ", "Delete")}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The admin's settings: AI keys, the team's instructions and learned rules. */
export function Settings({
  t,
  view,
  onView,
}: Readonly<{ t: T; view: SettingsView | null; onView: (view: SettingsView) => void }>) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    api<SettingsView>("settings", "GET").then(
      (first) => {
        onView(first);
        setOpen(first.ais.every((a) => !a.model));
      },
      (err) => {
        setError(codeOf(err));
        setOpen(true);
      },
    );
  }, [onView]);

  const change: Change = async (body) => {
    setBusy(true);
    setError("");
    try {
      const next = await api<SettingsView>("settings", "POST", body);
      onView(next);
      return next;
    } catch (err) {
      setError(codeOf(err));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const connected = view?.ais.filter((a) => a.model) ?? [];
  return (
    <details className="rounded-lg border border-border bg-card" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer px-4 py-3 font-semibold">{t("ตั้งค่า AI", "AI settings")}</summary>
      <div className="px-4 pb-4">
        <p role="status" className="min-h-5 text-sm text-destructive">
          {error && errorText(error, t)}
        </p>
        {view && (
          <fieldset disabled={busy} className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
            <div className="min-w-0">
              <h2 className="pb-2 text-sm font-medium">API key</h2>
              {view.ais.filter((ai) => OFFERED.includes(ai.id)).map((ai) => (
                <KeyRow key={`${ai.id}-${ai.model ? "on" : "off"}`} ai={ai} t={t} change={change} />
              ))}
              {OFFERED.includes("gemini") && (
                <label className="flex items-start gap-3 border-t border-border py-3 text-sm">
                  <input
                    id="note-paid"
                    type="checkbox"
                    className="mt-1 size-4"
                    checked={view.geminiPaid}
                    onChange={(e) => change({ action: "paid", paid: e.target.checked })}
                  />
                  {t(
                    "ยืนยันว่า Gemini key อยู่ในโปรเจกต์ที่เปิด Cloud Billing แล้ว ถ้าเป็นแบบฟรี Google นำข้อมูลไปพัฒนาโมเดลได้ ระบบจึงไม่ให้ใช้",
                    "The Gemini key belongs to a project with active Cloud Billing. Google may use free-tier data to improve its models, so free keys are blocked.",
                  )}
                </label>
              )}
              {connected.length > 1 && (
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">{t("AI ที่ตรวจและเขียนฉบับสุดท้าย", "AI that checks and writes the final note")}</span>
                  <select
                    id="note-lead"
                    className={FIELD}
                    value={view.lead ?? connected[0].id}
                    onChange={(e) => change({ action: "lead", id: e.target.value })}
                  >
                    {connected.map((a) => (
                      <option key={a.id} value={a.id}>
                        {AI_NAME[a.id]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="min-w-0 space-y-6">
              <Style key={view.style} value={view.style} t={t} change={change} />
              <Lessons lessons={view.lessons} t={t} change={change} />
            </div>
          </fieldset>
        )}
      </div>
    </details>
  );
}
