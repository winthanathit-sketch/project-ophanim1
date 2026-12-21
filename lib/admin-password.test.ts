import { describe, expect, it } from "vitest";
import {
  adminPassword,
  authorizeAdmin,
  clientIp,
  passwordMatches,
  TRIES_PER_IP,
} from "@/lib/admin-password";

function counter() {
  const m = new Map<string, number>();
  return {
    async incr(k: string) {
      const v = (m.get(k) ?? 0) + 1;
      m.set(k, v);
      return v;
    },
    async expire() {
      return 1;
    },
  };
}

describe("adminPassword", () => {
  it("reads ADMIN_PASSWORD, null when unset or empty", () => {
    expect(adminPassword({ ADMIN_PASSWORD: "x" } as unknown as NodeJS.ProcessEnv)).toBe("x");
    expect(adminPassword({ ADMIN_PASSWORD: "" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(adminPassword({} as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});

describe("passwordMatches", () => {
  it("matches only the exact password", () => {
    expect(passwordMatches("s3cret", "s3cret")).toBe(true);
    expect(passwordMatches("s3cre", "s3cret")).toBe(false);
    expect(passwordMatches("", "s3cret")).toBe(false);
    expect(passwordMatches(42, "s3cret")).toBe(false);
    expect(passwordMatches("s3cret", null)).toBe(false);
  });
});

describe("clientIp", () => {
  it("prefers x-real-ip, then the first x-forwarded-for hop", () => {
    expect(clientIp(new Headers({ "x-real-ip": " 1.2.3.4 " }))).toBe("1.2.3.4");
    expect(clientIp(new Headers({ "x-forwarded-for": "5.6.7.8, 9.9.9.9" }))).toBe("5.6.7.8");
    expect(clientIp(new Headers())).toBe("unknown");
    expect(clientIp(undefined)).toBe("unknown");
  });
});

describe("authorizeAdmin", () => {
  const admin = "boss@gmail.com";

  it("returns the admin user for the right password", async () => {
    expect(await authorizeAdmin("pw", "1.1.1.1", admin, "pw", null)).toEqual({
      id: admin,
      email: admin,
      name: "Admin",
    });
  });

  it("refuses a wrong password, or when admin or password is unset", async () => {
    expect(await authorizeAdmin("no", "1.1.1.1", admin, "pw", null)).toBeNull();
    expect(await authorizeAdmin("pw", "1.1.1.1", null, "pw", null)).toBeNull();
    expect(await authorizeAdmin("pw", "1.1.1.1", admin, null, null)).toBeNull();
  });

  it("locks an address out after too many tries, even with the right password", async () => {
    const store = counter();
    for (let i = 0; i < TRIES_PER_IP; i++) await authorizeAdmin("no", "2.2.2.2", admin, "pw", store);
    expect(await authorizeAdmin("pw", "2.2.2.2", admin, "pw", store)).toBeNull();
    expect(await authorizeAdmin("pw", "3.3.3.3", admin, "pw", store)).not.toBeNull();
  });

  it("locks everyone out after too many tries in total", async () => {
    const store = counter();
    for (let i = 0; i < 30; i++) await authorizeAdmin("no", `10.0.0.${i}`, admin, "pw", store);
    expect(await authorizeAdmin("pw", "4.4.4.4", admin, "pw", store)).toBeNull();
  });
});
