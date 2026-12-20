import { describe, expect, it } from "vitest";
import { isAllowedEmail, isAllowedProfile } from "@/lib/auth-domain";

const allowed = "owner@gmail.com, teammate@gmail.com";
const verified = { email: "owner@gmail.com", email_verified: true };

describe("isAllowedEmail", () => {
  it("admits only addresses explicitly listed, case-insensitively", () => {
    expect(isAllowedEmail("OWNER@gmail.com", allowed)).toBe(true);
    expect(isAllowedEmail("teammate@gmail.com", allowed)).toBe(true);
    expect(isAllowedEmail("stranger@gmail.com", allowed)).toBe(false);
  });

  it("rejects non-Gmail, lookalike domains and malformed addresses", () => {
    for (const email of ["owner@example.com", "owner@gmail.com.evil.example", "owner@@gmail.com", "@gmail.com", "owner+alias@gmail.com", "owner@googlemail.com", undefined, null, 42]) {
      expect(isAllowedEmail(email, allowed)).toBe(false);
    }
    expect(isAllowedEmail("ow.ner@gmail.com", allowed)).toBe(false);
  });

  it("fails closed when the list is absent, empty or invalid", () => {
    for (const list of [undefined, "", " ", ",", "owner@gmail.com,", "owner@gmail.com, admin@example.com"]) {
      expect(isAllowedEmail("owner@gmail.com", list)).toBe(false);
    }
  });
});

describe("isAllowedProfile", () => {
  it("admits a verified, explicitly listed personal Gmail account", () => {
    expect(isAllowedProfile(verified, allowed)).toBe(true);
  });

  it("rejects all other Gmail accounts, including unverified addresses", () => {
    expect(isAllowedProfile({ ...verified, email: "stranger@gmail.com" }, allowed)).toBe(false);
    for (const email_verified of [false, undefined, "true", 1]) {
      expect(isAllowedProfile({ ...verified, email_verified }, allowed)).toBe(false);
    }
  });

  it("refuses Workspace profiles and missing or malformed profile data", () => {
    expect(isAllowedProfile({ ...verified, hd: "example.com" }, allowed)).toBe(false);
    expect(isAllowedProfile({ email: "owner@example.com", email_verified: true }, allowed)).toBe(false);
    for (const profile of [null, undefined, "profile", {}, { email_verified: true }]) {
      expect(isAllowedProfile(profile, allowed)).toBe(false);
    }
    expect(isAllowedProfile(verified, undefined)).toBe(false);
  });
});
