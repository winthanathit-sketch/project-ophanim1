/**
 * What the note page keeps in Redis, under its own `note:` keys.
 *
 * - `note:team`: the team's rules and preferred wording. The admin alone
 *   changes it.
 * - `note:waiting`, `note:orders`: phrases from training that wait for the
 *   admin, and how many lessons of each order are finished.
 * - `note:saved:<email>`: each person's own saved notes, with internal data
 *   already hidden by the browser. The log itself is never sent or stored, and
 *   saved notes are never used to train anything.
 */
import { randomUUID } from "node:crypto";
import type { Done } from "./orders";
import type { Phrase, TeamKnowledge, TeamRule, Wording } from "./engine";

/** The slice of the Upstash client used here, so tests can pass a fake. */
export interface NoteStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<unknown>;
  hgetall(key: string): Promise<Record<string, unknown> | null>;
  hset(key: string, fields: Record<string, unknown>): Promise<unknown>;
  hdel(key: string, field: string): Promise<unknown>;
  hlen(key: string): Promise<number>;
  hexists(key: string, field: string): Promise<number | boolean>;
}

export const TEAM_KEY = "note:team";
const TEAM_LIMIT = 200;
const PHRASE_LIMIT = 500;
export const SAVED_LIMIT = 300;

export interface SavedNote {
  id: string;
  caseId: string;
  th: string;
  en: string;
  updated: number;
}

export async function readTeam(store: NoteStore): Promise<TeamKnowledge> {
  return { rules: [], wording: [], phrases: [], ...((await store.get(TEAM_KEY)) as Partial<TeamKnowledge> | null) };
}

async function writeTeam(store: NoteStore, team: TeamKnowledge): Promise<TeamKnowledge> {
  await store.set(TEAM_KEY, team);
  return team;
}

export async function addRule(store: NoteStore, rule: Omit<TeamRule, "id">): Promise<TeamKnowledge> {
  const team = await readTeam(store);
  return writeTeam(store, { ...team, rules: [{ ...rule, id: randomUUID() }, ...team.rules].slice(0, TEAM_LIMIT) });
}

/** Prefer one wording over another. A newer choice replaces an older one. */
export async function addWording(store: NoteStore, wording: Omit<Wording, "id">): Promise<TeamKnowledge> {
  const team = await readTeam(store);
  const others = team.wording.filter((w) => w.from !== wording.from);
  return writeTeam(store, { ...team, wording: [{ ...wording, id: randomUUID() }, ...others].slice(0, TEAM_LIMIT) });
}

const WAITING_KEY = "note:waiting";
const DONE_KEY = "note:orders";
const WAITING_LIMIT = 300;

/** Phrases that passed the check and wait for the admin. Only these can be
 *  taught, so text typed on the site can never become part of what the AI
 *  knows. */
export async function readWaiting(store: NoteStore): Promise<Phrase[]> {
  return ((await store.get(WAITING_KEY)) as Phrase[] | null) ?? [];
}

export async function addWaiting(store: NoteStore, scenario: string, finds: string[]): Promise<void> {
  const old = await readWaiting(store);
  const fresh = finds.filter((find) => !old.some((o) => o.scenario === scenario && o.find === find));
  if (fresh.length === 0) return;
  await store.set(WAITING_KEY, [...old, ...fresh.map((find) => ({ id: randomUUID(), scenario, find }))].slice(0, WAITING_LIMIT));
}

/** Take phrases off the waiting list and return them. */
export async function takeWaiting(store: NoteStore, ids: string[]): Promise<Phrase[]> {
  const waiting = await readWaiting(store);
  await store.set(WAITING_KEY, waiting.filter((p) => !ids.includes(p.id)));
  return waiting.filter((p) => ids.includes(p.id));
}

/** How many lessons of each training order are finished. */
export async function readDone(store: NoteStore): Promise<Done> {
  const rows = (await store.hgetall(DONE_KEY)) ?? {};
  return Object.fromEntries(Object.entries(rows).map(([id, n]) => [id, Number(n) || 0]));
}

export async function markDone(store: NoteStore, order: string): Promise<void> {
  const done = await readDone(store);
  await store.hset(DONE_KEY, { [order]: (done[order] ?? 0) + 1 });
}

/** Add phrases learned in training, leaving out any already known. */
export async function addPhrases(store: NoteStore, phrases: Omit<Phrase, "id">[]): Promise<TeamKnowledge> {
  const team = await readTeam(store);
  const old = team.phrases ?? [];
  const fresh = phrases.filter((p) => !old.some((o) => o.scenario === p.scenario && o.find === p.find));
  return writeTeam(store, { ...team, phrases: [...fresh.map((p) => ({ ...p, id: randomUUID() })), ...old].slice(0, PHRASE_LIMIT) });
}

export async function forget(store: NoteStore, id: string): Promise<TeamKnowledge> {
  const team = await readTeam(store);
  return writeTeam(store, {
    rules: team.rules.filter((r) => r.id !== id),
    wording: team.wording.filter((w) => w.id !== id),
    phrases: (team.phrases ?? []).filter((p) => p.id !== id),
  });
}

const savedKey = (email: string) => `note:saved:${email.toLowerCase()}`;

export async function listSaved(store: NoteStore, email: string): Promise<SavedNote[]> {
  const rows = (await store.hgetall(savedKey(email))) ?? {};
  return (Object.values(rows) as SavedNote[]).sort((a, b) => b.updated - a.updated);
}

/** Save a note. Null when the list is full, or the note to update is gone. */
export async function saveNote(
  store: NoteStore,
  email: string,
  note: Pick<SavedNote, "caseId" | "th" | "en"> & { id?: string },
  now = Date.now(),
): Promise<SavedNote | null> {
  const key = savedKey(email);
  const allowed = note.id
    ? Boolean(await store.hexists(key, note.id))
    : (await store.hlen(key)) < SAVED_LIMIT;
  if (!allowed) return null;
  const { caseId, th, en } = note;
  const saved: SavedNote = { id: note.id ?? randomUUID(), caseId, th, en, updated: now };
  await store.hset(key, { [saved.id]: saved });
  return saved;
}

export async function deleteNote(store: NoteStore, email: string, id: string): Promise<void> {
  await store.hdel(savedKey(email), id);
}
