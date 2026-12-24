/**
 * The app's store on Cloudflare D1. It answers the same calls as the Upstash
 * client this app uses, so nothing that reads or writes has to know which one
 * is behind it. Only the Cloudflare deployment has a database bound; anywhere
 * else `d1Store()` is null and Redis is used as before.
 *
 * Everything under `note:` (saved notes, team rules, the Gemini key) is sealed
 * with AES-256-GCM before it is written, so reading the database directly shows
 * none of it. The key comes from AUTH_SECRET: change that and those rows can no
 * longer be read.
 *
 * Every value travels as a bound parameter, never inside the SQL.
 */
import { authSecret } from "@/lib/auth-secret";
import { seal, unseal } from "@/lib/note/gemini";

export interface D1Result {
  results: Record<string, unknown>[];
  meta: { changes: number };
}
export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  all(): Promise<D1Result>;
}
export interface D1Database {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<D1Result[]>;
}

const holder = globalThis as { checkD1?: D1Database };

/** Called by the Worker's entry (worker/index.ts) with its database. */
export function bindD1(db: D1Database | undefined): void {
  holder.checkD1 = db;
}

const PRIVATE = "note:";
const SEALED = "sealed:";

function encode(key: string, value: unknown, secret: string | undefined): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (!key.startsWith(PRIVATE)) return text;
  if (!secret) throw new Error("No secret to seal private data with");
  return SEALED + seal(text, secret);
}

/** Text that is not JSON comes back as it is, the way Upstash does it. */
function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function decode(raw: unknown, secret: string | undefined): unknown {
  if (typeof raw !== "string") return null;
  if (!raw.startsWith(SEALED)) return parse(raw);
  const text = secret ? unseal(raw.slice(SEALED.length), secret) : null;
  return text === null ? null : parse(text);
}

/** One call: a statement, and how to read its answer. */
interface Step {
  sql: string;
  values: unknown[];
  read: (result: D1Result) => unknown;
}
interface SetOptions {
  ex?: number;
  nx?: boolean;
}

const changes = (r: D1Result) => r.meta.changes;

/** The calls that can also run in a pipeline. */
function steps(secret: string | undefined, now: () => number) {
  return {
    set(key: string, value: unknown, { ex, nx }: SetOptions = {}): Step {
      const guard = nx ? " WHERE kv.exp IS NOT NULL AND kv.exp <= ?4" : "";
      const values = [key, encode(key, value, secret), ex ? now() + ex * 1000 : null];
      return {
        sql: `INSERT INTO kv (k, v, exp) VALUES (?1, ?2, ?3) ON CONFLICT (k) DO UPDATE SET v = excluded.v, exp = excluded.exp${guard}`,
        values: nx ? [...values, now()] : values,
        read: (r) => (changes(r) > 0 ? "OK" : null),
      };
    },
    lpush: (key: string, value: unknown): Step => ({
      sql: "INSERT INTO items (k, v) VALUES (?1, ?2)",
      values: [key, encode(key, value, secret)],
      read: changes,
    }),
    /** Keep the newest `stop + 1`. The app only ever trims from the start. */
    ltrim: (key: string, _start: 0, stop: number): Step => ({
      sql: "DELETE FROM items WHERE k = ?1 AND id <= (SELECT id FROM items WHERE k = ?1 ORDER BY id DESC LIMIT 1 OFFSET ?2)",
      values: [key, stop + 1],
      read: () => "OK",
    }),
    lrange: (key: string, start: number, stop: number): Step => ({
      sql: "SELECT v FROM items WHERE k = ?1 ORDER BY id DESC LIMIT ?2 OFFSET ?3",
      values: [key, stop - start + 1, start],
      read: (r) => r.results.map((row) => decode(row.v, secret)),
    }),
  };
}

export function createD1Store(db: D1Database, secret: string | undefined, now: () => number = Date.now) {
  const make = steps(secret, now);
  const prepare = ({ sql, values }: Step) => db.prepare(sql).bind(...values);
  const run = async (step: Step) => step.read(await prepare(step).all());
  const all = async (sql: string, ...values: unknown[]) => db.prepare(sql).bind(...values).all();

  return {
    set: (key: string, value: unknown, options?: SetOptions) => run(make.set(key, value, options)),
    lpush: (key: string, value: unknown) => run(make.lpush(key, value)),
    ltrim: (key: string, start: 0, stop: number) => run(make.ltrim(key, start, stop)),
    lrange: async (key: string, start: number, stop: number) => (await run(make.lrange(key, start, stop))) as unknown[],
    lindex: async (key: string, at: number) => ((await run(make.lrange(key, at, at))) as unknown[])[0] ?? null,
    async get(key: string) {
      const { results } = await all("SELECT v FROM kv WHERE k = ?1 AND (exp IS NULL OR exp > ?2)", key, now());
      return decode(results[0]?.v, secret);
    },
    async incr(key: string) {
      const { results } = await all(
        `INSERT INTO kv (k, v) VALUES (?1, '1') ON CONFLICT (k) DO UPDATE SET
           v = CASE WHEN kv.exp <= ?2 THEN '1' ELSE CAST(CAST(kv.v AS INTEGER) + 1 AS TEXT) END,
           exp = CASE WHEN kv.exp <= ?2 THEN NULL ELSE kv.exp END
         RETURNING v`,
        key,
        now(),
      );
      return Number(results[0].v);
    },
    async expire(key: string, seconds: number) {
      return changes(await all("UPDATE kv SET exp = ?2 WHERE k = ?1", key, now() + seconds * 1000));
    },
    async hgetall(key: string) {
      const { results } = await all("SELECT f, v FROM fields WHERE k = ?1", key);
      return results.length ? Object.fromEntries(results.map((row) => [row.f as string, decode(row.v, secret)])) : null;
    },
    async hset(key: string, fields: Record<string, unknown>) {
      const rows = Object.entries(fields).map(([f, v]) =>
        db
          .prepare("INSERT INTO fields (k, f, v) VALUES (?1, ?2, ?3) ON CONFLICT (k, f) DO UPDATE SET v = excluded.v")
          .bind(key, f, encode(key, v, secret)),
      );
      if (rows.length) await db.batch(rows);
      return rows.length;
    },
    hdel: async (key: string, field: string) => changes(await all("DELETE FROM fields WHERE k = ?1 AND f = ?2", key, field)),
    hlen: async (key: string) => Number((await all("SELECT COUNT(*) AS n FROM fields WHERE k = ?1", key)).results[0].n),
    hexists: async (key: string, field: string) =>
      (await all("SELECT 1 FROM fields WHERE k = ?1 AND f = ?2", key, field)).results.length,
    /** Sets share the table for hashes, with the member as the field. */
    sadd: async (key: string, member: string) =>
      changes(await all("INSERT INTO fields (k, f, v) VALUES (?1, ?2, '1') ON CONFLICT (k, f) DO NOTHING", key, member)),
    srem: async (key: string, member: string) => changes(await all("DELETE FROM fields WHERE k = ?1 AND f = ?2", key, member)),
    sismember: async (key: string, member: string) =>
      (await all("SELECT 1 FROM fields WHERE k = ?1 AND f = ?2", key, member)).results.length,
    smembers: async (key: string) => (await all("SELECT f FROM fields WHERE k = ?1", key)).results.map((row) => row.f as string),
    /** Several calls in one trip, which D1 runs as one transaction. */
    pipeline() {
      const queue: Step[] = [];
      const add =
        <A extends unknown[]>(step: (...args: A) => Step) =>
        (...args: A) => {
          queue.push(step(...args));
          return line;
        };
      const line = {
        set: add(make.set),
        lpush: add(make.lpush),
        ltrim: add(make.ltrim),
        lrange: add(make.lrange),
        async exec() {
          if (queue.length === 0) return [];
          const answers = await db.batch(queue.map(prepare));
          return answers.map((answer, i) => queue[i].read(answer));
        },
      };
      return line;
    },
  };
}
export type D1Store = ReturnType<typeof createD1Store>;

/** The store on the bound database, or null when there is none. */
export function d1Store(): D1Store | null {
  return holder.checkD1 ? createD1Store(holder.checkD1, authSecret()) : null;
}

/** Remove what has expired. Run daily by the Worker. */
export async function sweepD1(db: D1Database, now = Date.now()): Promise<void> {
  await db.prepare("DELETE FROM kv WHERE exp <= ?1").bind(now).all();
}
