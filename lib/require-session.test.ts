import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `requireSession` imports `@/auth` lazily, and `@/auth` boots Auth.js, which
// reaches for `next/server` and does not resolve under Vitest. Mocking the
// module keeps this a pure unit test: what is under test is the decision, not
// Auth.js's session parsing.
const { authMock } = vi.hoisted(() => ({ authMock: vi.fn() }));
vi.mock("@/auth", () => ({ auth: authMock }));

const { requireSession } = await import("@/lib/require-session");

describe("requireSession", () => {
  beforeEach(() => {
    authMock.mockReset();
    vi.stubEnv("ALLOWED_GMAIL_EMAILS", "owner@gmail.com");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("lets an authorized Gmail caller through", async () => {
    authMock.mockResolvedValue({ user: { email: "owner@gmail.com" } });
    expect(await requireSession()).toBeNull();
  });

  it("refuses a signed-in caller who is not on the Gmail allowlist", async () => {
    for (const email of ["other@gmail.com", "someone@example.com", undefined]) {
      authMock.mockResolvedValue({ user: { email } });
      expect((await requireSession())?.status).toBe(401);
    }
  });

  it("refuses a previously authorized session after its address is removed", async () => {
    authMock.mockResolvedValue({ user: { email: "owner@gmail.com" } });
    vi.stubEnv("ALLOWED_GMAIL_EMAILS", "other@gmail.com");
    expect((await requireSession())?.status).toBe(401);
  });

  it("refuses when there is no session at all", async () => {
    authMock.mockResolvedValue(null);

    const refusal = await requireSession();
    expect(refusal).toBeInstanceOf(Response);
    expect(refusal?.status).toBe(401);
    await expect(refusal?.json()).resolves.toEqual({ error: "Unauthorized" });
  });

  // A session object with no user is not a signed-in caller. Checking only for
  // the session's presence would let this through.
  it("refuses a session carrying no user", async () => {
    authMock.mockResolvedValue({});
    expect((await requireSession())?.status).toBe(401);
  });
});

describe("requireSession under next dev", () => {
  it("waves every caller through, as the proxy does", async () => {
    vi.stubEnv("NODE_ENV", "development");
    try {
      expect(await requireSession()).toBeNull();
      expect(authMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
