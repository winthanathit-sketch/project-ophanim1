"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SEVERITIES, type TeamKnowledge } from "@/lib/note/engine";
import { api, codeOf, errorText, FIELD, type T } from "./shared";

const BLANK_RULE = { find: "", severity: "", th: "", en: "" };
const BLANK_WORDING = { from: "", to: "" };

/** The admin's instructions to the AI: rules by keyword, and wording. */
export function Team({
  t,
  team,
  onTeam,
}: Readonly<{ t: T; team: TeamKnowledge; onTeam: (team: TeamKnowledge) => void }>) {
  const [rule, setRule] = useState(BLANK_RULE);
  const [wording, setWording] = useState(BLANK_WORDING);
  const [error, setError] = useState("");

  const send = async (method: "POST" | "DELETE", body: unknown) => {
    setError("");
    try {
      onTeam(await api<TeamKnowledge>("team", method, body));
      return true;
    } catch (err) {
      setError(codeOf(err));
      return false;
    }
  };
  const addRule = async () => {
    if (await send("POST", { kind: "rule", ...rule })) setRule(BLANK_RULE);
  };
  const addWording = async () => {
    if (await send("POST", { kind: "wording", ...wording })) setWording(BLANK_WORDING);
  };

  const rows = [
    ...team.rules.map((r) => ({
      id: r.id,
      text: `${t("ถ้าพบ", "If")} "${r.find}" → ${[r.severity, r.th, r.en].filter(Boolean).join(" · ")}`,
    })),
    ...team.wording.map((w) => ({ id: w.id, text: `"${w.from}" → "${w.to}"` })),
  ];
  return (
    <details className="rounded-lg border border-border bg-card">
      <summary className="cursor-pointer px-4 py-3 font-semibold">{t("คำสั่งของเรา", "Our instructions")}</summary>
      <div className="space-y-5 px-4 pb-4">
        <p role="status" className="min-h-5 text-sm text-destructive">{error && errorText(error, t)}</p>
        <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
          <fieldset className="min-w-0 space-y-2">
            <legend className="pb-2 text-sm font-medium">{t("กฎ: ถ้าพบคำนี้ ให้ทำแบบนี้", "Rule: when these words appear, do this")}</legend>
            <input id="rule-find" className={FIELD} maxLength={500} value={rule.find} aria-label={t("คำที่ต้องพบ", "Words to find")} placeholder={t("คำที่ต้องพบ คั่นด้วยจุลภาค", "Words to find, separated by commas")} onChange={(e) => setRule({ ...rule, find: e.target.value })} />
            <select id="rule-severity" className={FIELD} value={rule.severity} aria-label="Severity" onChange={(e) => setRule({ ...rule, severity: e.target.value })}>
              <option value="">{t("ไม่เปลี่ยน Severity", "Keep the severity")}</option>
              {SEVERITIES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <input id="rule-th" className={FIELD} maxLength={500} value={rule.th} aria-label={t("ข้อความไทยที่เพิ่ม", "Thai text to add")} placeholder={t("ข้อความไทยที่เพิ่มในส่วนวิเคราะห์", "Thai text to add to the analysis")} onChange={(e) => setRule({ ...rule, th: e.target.value })} />
            <input id="rule-en" className={FIELD} maxLength={500} value={rule.en} aria-label={t("ข้อความอังกฤษที่เพิ่ม", "English text to add")} placeholder={t("ข้อความอังกฤษที่เพิ่มในส่วนวิเคราะห์", "English text to add to the analysis")} onChange={(e) => setRule({ ...rule, en: e.target.value })} />
            <Button size="lg" onClick={addRule}>{t("เพิ่มกฎ", "Add rule")}</Button>
          </fieldset>
          <fieldset className="min-w-0 space-y-2">
            <legend className="pb-2 text-sm font-medium">{t("สำนวน: เปลี่ยนคำให้เป็นแบบของเรา", "Wording: say it our way")}</legend>
            <input id="word-from" className={FIELD} maxLength={500} value={wording.from} aria-label={t("ข้อความเดิม", "Original text")} placeholder={t("ข้อความเดิม", "Original text")} onChange={(e) => setWording({ ...wording, from: e.target.value })} />
            <input id="word-to" className={FIELD} maxLength={500} value={wording.to} aria-label={t("เปลี่ยนเป็น", "Change to")} placeholder={t("เปลี่ยนเป็น", "Change to")} onChange={(e) => setWording({ ...wording, to: e.target.value })} />
            <Button size="lg" onClick={addWording}>{t("เพิ่มสำนวน", "Add wording")}</Button>
          </fieldset>
        </div>
        <ul>
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 border-t border-border py-2 text-sm">
              <span className="min-w-0 flex-1 wrap-anywhere">{r.text}</span>
              <Button variant="outline" onClick={() => send("DELETE", { id: r.id })}>{t("ลบ", "Delete")}</Button>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
