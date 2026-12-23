/**
 * What the note page keeps in Redis, under its own `note:` keys.
 *
 * - `note:config`: the AI keys (encrypted), the team's instructions and the
 *   rules learned from corrections. The admin alone changes it.
 * - `note:saved:<email>`: each person's own saved notes, already masked. The
 *   raw log is never stored, and saved notes are never shown to the AI.
 */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { PROVIDER_IDS, type ProviderId } from "./providers";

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

export const CONFIG_KEY = "note:config";
export const STYLE_MAX = 6000;
export const LESSON_MAX = 500;
const LESSONS_LIMIT = 100;
export const SAVED_LIMIT = 300;

export interface Lesson {
  id: string;
  text: string;
}
interface StoredKey {
  sealed: string;
  model: string;
}
export interface NoteConfig {
  keys: Partial<Record<ProviderId, StoredKey>>;
  /** Google may use free-tier Gemini data, so a key needs this confirmed. */
  geminiPaid: boolean;
  lead: ProviderId | null;
  style: string;
  lessons: Lesson[];
}
export interface SavedNote {
  id: string;
  caseId: string;
  th: string;
  en: string;
  updated: number;
}
export interface Writer {
  id: ProviderId;
  key: string;
  model: string;
}

const EMPTY: NoteConfig = { keys: {}, geminiPaid: false, lead: null, style: "", lessons: [] };

export async function readConfig(store: NoteStore): Promise<NoteConfig> {
  return { ...EMPTY, ...((await store.get(CONFIG_KEY)) as Partial<NoteConfig> | null) };
}

export async function writeConfig(store: NoteStore, config: NoteConfig): Promise<void> {
  await store.set(CONFIG_KEY, config);
}

function cipherKey(secret: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "", "check:note:api-keys", 32));
}

export function seal(plain: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cipherKey(secret), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

/** The key, or null when it was sealed with another AUTH_SECRET. */
export function unseal(sealed: string, secret: string): string | null {
  try {
    const raw = Buffer.from(sealed, "base64");
    const decipher = createDecipheriv("aes-256-gcm", cipherKey(secret), raw.subarray(0, 12), {
      authTagLength: 16,
    });
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** The AIs ready to write, the lead first. */
export function writers(config: NoteConfig, secret: string): Writer[] {
  const ready: Writer[] = [];
  for (const id of PROVIDER_IDS) {
    const stored = config.keys[id];
    if (!stored || (id === "gemini" && !config.geminiPaid)) continue;
    const key = unseal(stored.sealed, secret);
    if (key) ready.push({ id, key, model: stored.model });
  }
  return ready.sort((a, b) => Number(b.id === config.lead) - Number(a.id === config.lead));
}

export function addLesson(config: NoteConfig, raw: string): NoteConfig {
  const text = raw.trim().slice(0, LESSON_MAX);
  if (!text || config.lessons.some((l) => l.text === text)) return config;
  return { ...config, lessons: [{ id: randomUUID(), text }, ...config.lessons].slice(0, LESSONS_LIMIT) };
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
  const saved: SavedNote = {
    id: note.id ?? randomUUID(),
    caseId: note.caseId,
    th: note.th,
    en: note.en,
    updated: now,
  };
  await store.hset(key, { [saved.id]: saved });
  return saved;
}

export async function deleteNote(store: NoteStore, email: string, id: string): Promise<void> {
  await store.hdel(savedKey(email), id);
}
