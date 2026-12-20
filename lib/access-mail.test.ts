import { describe, expect, it, vi } from "vitest";

const sendMail = vi.fn().mockResolvedValue({});
const createTransport = vi.fn(() => ({ sendMail }));
vi.mock("nodemailer", () => ({ createTransport }));

const {
  accessRequestMessage,
  approveLink,
  mailConfig,
  sendAccessRequestEmail,
  siteUrl,
} = await import("@/lib/access-mail");

describe("mailConfig", () => {
  it("needs a Gmail user and an app password", () => {
    expect(mailConfig({ GMAIL_USER: "A@gmail.com", GMAIL_APP_PASSWORD: "abcd efgh" })).toEqual({
      user: "a@gmail.com",
      pass: "abcdefgh",
    });
    expect(mailConfig({ GMAIL_USER: "a@gmail.com" })).toBeNull();
    expect(mailConfig({ GMAIL_USER: "a@work.com", GMAIL_APP_PASSWORD: "x" })).toBeNull();
    expect(mailConfig()).toBe(mailConfig(process.env));
  });
});

describe("siteUrl / approveLink", () => {
  it("prefers AUTH_URL, then the Vercel production host", () => {
    expect(siteUrl({ AUTH_URL: "https://x.dev/", VERCEL_PROJECT_PRODUCTION_URL: "y.app" })).toBe("https://x.dev");
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "y.app" })).toBe("https://y.app");
    expect(siteUrl({})).toBe("http://localhost:3000");
    expect(siteUrl()).toBe(siteUrl(process.env));
  });

  it("encodes the address", () => {
    expect(approveLink("https://y.app", "a+b@gmail.com")).toBe(
      "https://y.app/admin/approve?email=a%2Bb%40gmail.com",
    );
  });
});

describe("accessRequestMessage", () => {
  it("addresses the admin and links to the approve page, escaped", () => {
    const m = accessRequestMessage("a<b>@gmail.com", "boss@gmail.com", "boss@gmail.com", "https://y.app");
    expect(m.to).toBe("boss@gmail.com");
    expect(m.subject).toContain("a<b>@gmail.com");
    expect(m.text).toContain("https://y.app/admin/approve?email=a%3Cb%3E%40gmail.com");
    expect(m.html).not.toContain("<b>a<b>");
    expect(m.html).toContain("&#60;");
  });
});

describe("sendAccessRequestEmail", () => {
  it("does nothing when unconfigured", async () => {
    await sendAccessRequestEmail("a@gmail.com", "boss@gmail.com", {});
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("sends through Gmail when configured", async () => {
    await sendAccessRequestEmail("a@gmail.com", "boss@gmail.com", {
      GMAIL_USER: "boss@gmail.com",
      GMAIL_APP_PASSWORD: "pw",
      VERCEL_PROJECT_PRODUCTION_URL: "y.app",
    });
    expect(createTransport).toHaveBeenCalledWith({
      service: "gmail",
      auth: { user: "boss@gmail.com", pass: "pw" },
    });
    expect(sendMail.mock.calls[0][0].to).toBe("boss@gmail.com");
  });
});
