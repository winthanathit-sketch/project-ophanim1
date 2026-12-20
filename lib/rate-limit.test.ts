import { describe, expect, it, vi } from "vitest";
import { overLimit, type CounterStore } from "@/lib/rate-limit";

function fake(): CounterStore & { expired: string[] } {
  const m = new Map<string, number>();
  const expired: string[] = [];
  return {
    expired,
    incr: async (k) => {
      const n = (m.get(k) ?? 0) + 1;
      m.set(k, n);
      return n;
    },
    expire: async (k) => {
      expired.push(k);
    },
  };
}

describe("overLimit", () => {
  const now = 120_000 + 15_000;

  it("lets requests through up to the limit, then refuses", async () => {
    const s = fake();
    for (let i = 0; i < 3; i++) expect((await overLimit(s, "A@gmail.com", 3, now)).limited).toBe(false);
    const r = await overLimit(s, "a@gmail.com", 3, now);
    expect(r.limited).toBe(true);
    expect(r.retryAfter).toBe(45);
    expect(s.expired).toEqual(["rl:2:a@gmail.com"]);
  });

  it("starts a fresh window each minute", async () => {
    const s = fake();
    await overLimit(s, "a@gmail.com", 1, now);
    expect((await overLimit(s, "a@gmail.com", 1, now + 60_000)).limited).toBe(false);
  });

  it("fails open without Redis or on errors", async () => {
    expect((await overLimit(null, "a@gmail.com")).limited).toBe(false);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken: CounterStore = {
      incr: async () => {
        throw new Error("down");
      },
      expire: async () => undefined,
    };
    expect((await overLimit(broken, "a@gmail.com")).limited).toBe(false);
  });

  it("uses the default limit and clock", async () => {
    expect((await overLimit(fake(), "a@gmail.com")).limited).toBe(false);
  });
});
