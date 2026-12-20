import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireSessionMock, redirectMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn(),
  redirectMock: vi.fn(),
}));
vi.mock("@/lib/require-session", () => ({ requireSession: requireSessionMock }));
vi.mock("next/navigation", () => ({ redirect: redirectMock }));

import { requirePageSession } from "@/lib/require-page-session";

describe("requirePageSession", () => {
  beforeEach(() => {
    requireSessionMock.mockReset();
    redirectMock.mockReset();
  });

  it("allows a session accepted by the shared gate", async () => {
    requireSessionMock.mockResolvedValue(null);
    await requirePageSession();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("redirects rejected sessions to sign-in", async () => {
    requireSessionMock.mockResolvedValue(new Response(null, { status: 401 }));
    await requirePageSession();
    expect(redirectMock).toHaveBeenCalledWith("/sign-in");
  });
});
