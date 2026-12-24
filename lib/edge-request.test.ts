import { expect, it } from "vitest";
import { httpsAddress, trustedRequest } from "./edge-request";

it("believes only the address Cloudflare saw", async () => {
  const sent = { "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2, 3.3.3.3", forwarded: "for=4.4.4.4", cookie: "a=b" };
  const seen = trustedRequest(new Request("https://x/", { method: "POST", body: "hi", headers: { ...sent, "cf-connecting-ip": "203.0.113.9" } }));
  expect(seen.headers.get("x-real-ip")).toBe("203.0.113.9");
  expect(seen.headers.get("x-forwarded-for")).toBe("203.0.113.9");
  expect(seen.headers.has("forwarded")).toBe(false);
  expect(seen.headers.get("cookie")).toBe("a=b");
  expect(await seen.text()).toBe("hi");
  expect(trustedRequest(new Request("https://x/", { headers: sent })).headers.get("x-real-ip")).toBeNull();
});

it("sends plain http to https, except on this machine", () => {
  expect(httpsAddress("http://a.workers.dev/note?x=1")).toBe("https://a.workers.dev/note?x=1");
  expect(httpsAddress("https://a.workers.dev/")).toBeNull();
  expect(httpsAddress("http://localhost:3300/")).toBeNull();
});
