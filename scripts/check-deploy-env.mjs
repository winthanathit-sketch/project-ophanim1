// Run in the deployment environment (or with Bun's --env-file=.env.local).
// Print names, never values, so the report can safely be pasted into a CI log.
const required = ["AUTH_SECRET", "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET", "ALLOWED_GMAIL_EMAILS"];
const errors = required.filter((name) => !process.env[name]?.trim()).map((name) => "Missing " + name);
const secret = process.env.AUTH_SECRET?.trim();
if (secret && secret.length < 32) errors.push("AUTH_SECRET must be at least 32 characters");
const gmail = process.env.ALLOWED_GMAIL_EMAILS?.trim();
if (gmail && !gmail.split(",").every((entry) => /^[a-z0-9]+(?:\.[a-z0-9]+)*@gmail\.com$/.test(entry.trim().toLowerCase()))) {
  errors.push("ALLOWED_GMAIL_EMAILS must contain only exact personal Gmail addresses");
}
for (const [a, b] of [["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"], ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"], ["KV_REST_API_URL", "KV_REST_API_TOKEN"]]) {
  if (Boolean(process.env[a]?.trim()) !== Boolean(process.env[b]?.trim())) {
    errors.push("Incomplete optional pair: " + a + " / " + b);
  }
}
if (errors.length) {
  for (const error of errors) console.error(error);
  process.exitCode = 1;
} else {
  console.log("Deployment environment configuration is present. Test Google OAuth and enabled TI sources on the deployed host.");
}
