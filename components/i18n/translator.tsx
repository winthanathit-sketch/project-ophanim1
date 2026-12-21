"use client";

import { useEffect } from "react";
import { translateTh } from "@/lib/i18n/th";

const ATTRS = ["placeholder", "title", "aria-label"] as const;
const SKIP = new Set(["SCRIPT", "STYLE", "CODE", "PRE", "TEXTAREA", "INPUT"]);

function translateText(node: Text) {
  const parent = node.parentElement;
  if (!parent || SKIP.has(parent.tagName) || parent.closest("[data-no-translate]")) return;
  const raw = node.nodeValue ?? "";
  const th = translateTh(raw);
  if (th && th !== raw.trim()) {
    const lead = /^\s*/.exec(raw)?.[0] ?? "";
    const tail = /\s*$/.exec(raw)?.[0] ?? "";
    node.nodeValue = lead + th + tail;
  }
}

function translateAttrs(el: Element) {
  if (el.closest("[data-no-translate]")) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const th = translateTh(v);
    if (th && th !== v) el.setAttribute(a, th);
  }
}

function translateTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return translateText(root as Text);
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  translateAttrs(el);
  el.querySelectorAll("[placeholder],[title],[aria-label]").forEach(translateAttrs);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) translateText(n as Text);
}

/**
 * The TH view. The app renders English; this swaps every text node and label
 * attribute that has a Thai entry, and keeps doing so as React updates the
 * page. It only rewrites node text, never adds or removes nodes, so React's
 * own updates keep working (a changed string comes back in English and is
 * translated again). Indicators, codes and provider findings stay as they are.
 */
export function Translator({ lang }: Readonly<{ lang: "th" | "en" }>) {
  useEffect(() => {
    const html = document.documentElement;
    if (lang !== "th") {
      html.removeAttribute("data-i18n");
      return;
    }
    translateTree(document.body);
    html.removeAttribute("data-i18n");
    const obs = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === "characterData") translateText(r.target as Text);
        else if (r.type === "attributes") translateAttrs(r.target as Element);
        else r.addedNodes.forEach(translateTree);
      }
    });
    obs.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS],
    });
    return () => obs.disconnect();
  }, [lang]);
  return null;
}
