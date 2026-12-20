/**
 * Per-user rate limit for the API routes that call third-party services.
 *
 * A fixed one-minute window counted in Redis (INCR, then EXPIRE on the first
 * hit). Keyed by the signed-in email, so one account cannot burn the
 * deployment's API quotas or hammer the sources. Without Redis, or if Redis
 * errors, requests are let through: the session check has already passed,
 * and an outage of the counter should not take the tool down.
 */
export interface CounterStore {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
}

export const RATE_LIMIT_PER_MINUTE = 60;

export async function overLimit(
  store: CounterStore | null,
  who: string,
  limit = RATE_LIMIT_PER_MINUTE,
  now = Date.now(),
): Promise<{ limited: boolean; retryAfter: number }> {
  if (!store) return { limited: false, retryAfter: 0 };
  const window = Math.floor(now / 60_000);
  const key = `rl:${window}:${who.toLowerCase()}`;
  try {
    const count = await store.incr(key);
    if (count === 1) await store.expire(key, 70);
    const retryAfter = 60 - Math.floor((now % 60_000) / 1000);
    return { limited: count > limit, retryAfter };
  } catch (err) {
    console.error("[rate-limit] counter failed:", err);
    return { limited: false, retryAfter: 0 };
  }
}
