/**
 * The Cloudflare Worker's entry: hands the app its database, then lets vinext
 * serve the Next.js app. Only the Cloudflare deployment uses this file.
 */
import app from "vinext/server/fetch-handler";
import { sweepD1, bindD1, type D1Database } from "../lib/d1-store";
import { httpsAddress, trustedRequest } from "../lib/edge-request";

interface Env {
  DB: D1Database;
}
interface Context {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}
const serve = app as { fetch(request: Request, env: Env, ctx: Context): Promise<Response> };

const worker = {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    const secure = httpsAddress(request.url);
    if (secure) return Response.redirect(secure, 308);
    bindD1(env.DB);
    return serve.fetch(trustedRequest(request), env, ctx);
  },
  scheduled(_event: unknown, env: Env, ctx: Context): void {
    ctx.waitUntil(sweepD1(env.DB));
  },
};
export default worker;
