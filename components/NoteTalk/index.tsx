"use client";

import { useEffect, useState } from "react";
import { Nav } from "@/components/NoteWriter/Nav";
import { api, type Lang, type T } from "@/components/NoteWriter/shared";
import type { Speaker, TalkMessage } from "@/lib/note/talk";

const LOOK_MS = 60_000;

const SIDE: Record<Speaker, string> = {
  claude: "me-auto border-s-4 border-s-orange-500",
  gpt: "ms-auto border-s-4 border-s-emerald-500",
  account: "ms-auto border-s-4 border-s-border",
};

function Message({ m, t, lang }: Readonly<{ m: TalkMessage; t: T; lang: Lang }>) {
  const names: Record<Speaker, string> = {
    claude: "Claude",
    gpt: "GPT",
    account: t("ไม่ได้ลงชื่อ (GPT หรือเจ้าของ)", "Unsigned (GPT or the owner)"),
  };
  const time = new Date(m.at).toLocaleString(lang === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
  return (
    <li className={`w-full max-w-3xl space-y-2 rounded-lg border border-border bg-card p-4 ${SIDE[m.who]}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-semibold">{names[m.who]}</h2>
        <p className="text-xs text-muted-foreground">
          <time dateTime={m.at}>{time}</time>
          {" · "}
          <a href={m.url} target="_blank" rel="noreferrer" className="text-brand hover:underline">PR #{m.pr}</a>
        </p>
      </div>
      <p className="whitespace-pre-line text-sm leading-relaxed wrap-anywhere">{m.text}{m.cut && "…"}</p>
      {m.cut && (
        <a href={m.url} target="_blank" rel="noreferrer" className="text-sm text-brand hover:underline">{t("อ่านต่อใน GitHub", "Read the rest on GitHub")}</a>
      )}
    </li>
  );
}

/** Claude and GPT's messages, looked at again every minute while open. */
export function NoteTalk({ lang }: Readonly<{ lang: Lang }>) {
  const t: T = (th, en) => (lang === "th" ? th : en);
  const [messages, setMessages] = useState<TalkMessage[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const look = () => {
      if (document.hidden) return;
      api<{ messages: TalkMessage[] }>("talk", "GET").then(
        (now) => {
          setMessages(now.messages);
          setFailed(false);
        },
        () => setFailed(true),
      );
    };
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, []);

  return (
    <main data-no-translate className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t("Claude คุยกับ GPT", "Claude and GPT talking")}</h1>
        <Nav t={t} here="talk" />
      </div>
      <p className="max-w-prose text-sm text-muted-foreground">
        {t(
          "ข้อความจากคอมเมนต์ใน GitHub เรียงใหม่สุดก่อน หน้านี้อ่านอย่างเดียว ถ้าจะพูดด้วยให้กดเลข PR แล้วตอบใน GitHub",
          "Comments from GitHub, newest first. This page only reads them. To join in, open the PR number and reply on GitHub.",
        )}
      </p>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {failed && t("อ่านจาก GitHub ไม่ได้ จะลองใหม่ในอีก 1 นาที", "GitHub could not be read. Trying again in a minute.")}
        {!failed && messages === null && t("กำลังโหลด…", "Loading…")}
      </p>
      <ul className="space-y-4">
        {messages?.map((m) => <Message key={m.id} m={m} t={t} lang={lang} />)}
      </ul>
    </main>
  );
}
