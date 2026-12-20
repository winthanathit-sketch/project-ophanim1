# Threat Intelligence

Check an **IPv4 address, domain, or file hash** (MD5/SHA-1/SHA-256) against many
threat-intelligence sources and get a single normalized risk verdict (0-100).
Paste one indicator into the search box and the type is detected automatically -
no mode toggle. Defanged input (`evil[.]com`, `185.220.101[.]1`, `hxxps://…`,
`sha256:…`) is refanged before checking. Built with Next.js (App Router) +
TypeScript.

## IP sources

Works out of the box, **no API key required**:

| Source             | What it provides                                |
| ------------------ | ----------------------------------------------- |
| ip-api.com         | Geolocation, ASN, ISP, proxy/hosting flag       |
| ipwho.is           | Second geolocation/ASN opinion (reconciled)     |
| freeipapi.com      | Third geolocation/ASN opinion (reconciled)      |
| RDAP (RIR)         | Authoritative allocation country + network name |
| Reverse DNS (FCrDNS)| PTR + forward-confirmed reverse DNS             |
| Research scanner ID| Names Shodan/Censys/Shadowserver/… from their own PTR |
| Cloud provider ranges| AWS/GCP/Cloudflare published prefixes, with region + service |
| RIPEstat           | Announced BGP prefix + origin ASN (RIPE NCC)    |
| PeeringDB          | Network class (ISP/Content/Hosting/…), traffic level |
| Shodan InternetDB  | Open ports, known CVEs, host tags               |
| DNS Blocklists     | Spamhaus, SpamCop, Barracuda, DroneBL, …        |
| blocklist.de       | Recent attack/abuse report counts               |
| IPsum              | Aggregated reputation across 30+ blocklists     |
| Feodo Tracker      | Known botnet C2 IPs (abuse.ch)                  |
| ET Open            | Known compromised hosts (Emerging Threats)      |
| Tor Project        | Tor relay / exit node membership                |
| DShield (SANS ISC) | Which public feeds have seen the IP, and the date range for each |

Geolocation is **reconciled across multiple providers**: matching values raise a
per-field confidence (country, city, ASN, coordinates), disagreements are
surfaced, and the RIR allocation country (RDAP) breaks country ties.

Enabled only when an API key is set (free signup):

| Source         | Env var                              |
| -------------- | ------------------------------------ |
| ipinfo.io      | `IPINFO_TOKEN` (extra geo/ASN vote)  |
| ipgeolocation.io | `IPGEOLOCATION_API_KEY` (extra geo vote) |
| VirusTotal     | `VIRUSTOTAL_API_KEY`                 |
| AbuseIPDB      | `ABUSEIPDB_API_KEY`                  |
| GreyNoise      | `GREYNOISE_API_KEY`                  |
| ThreatFox      | `THREATFOX_API_KEY`                  |

Sources without a key are shown in the UI as "No key" and skipped - add a key in
`.env.local` and they light up automatically.

## Domain sources

Works out of the box, **no API key required**:

| Source        | What it provides                                  |
| ------------- | ------------------------------------------------- |
| DNS Records   | A/AAAA/MX/NS/TXT/SOA/CNAME/CAA, SPF/DMARC, PTR, DNSSEC, multi-resolver agreement (Cloudflare + Google DoH) |
| Domain Geo    | Geolocates the DNS resolvers' consensus A record(s), voted across IPs |
| RPKI Origin Validation | Checks the resolved IP's announced BGP route against RIPEstat's RPKI validity |
| Reverse DNS (FCrDNS) | Forward-confirms the resolved IP's PTR record, same check the IP pipeline runs |
| Globalping    | Resolves the domain from real probes on six continents; surfaces regional splits for a human to read |
| RDAP / WHOIS  | Registration date, registrar, age, status         |
| Spamhaus DBL  | Domain block list (spam/phish/malware/botnet)     |
| SURBL         | Domain reputation block list                      |
| Quad9         | Security-DNS blocking (vs. a control resolver)     |
| OpenPhish     | Community phishing feed (active phishing hosts)    |
| Tranco        | Research-grade popularity rank, a benign signal for well-known domains |

Enabled only when an API key is set:

| Source                | Env var                              |
| --------------------- | ------------------------------------ |
| URLhaus               | `THREATFOX_API_KEY` (abuse.ch key)   |
| Google Safe Browsing  | `GOOGLE_SAFE_BROWSING_API_KEY`       |
| VirusTotal            | `VIRUSTOTAL_API_KEY`                 |
| ThreatFox             | `THREATFOX_API_KEY`                  |
| Cloudflare Radar      | `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` |

> Cloudflare Radar supplies the domain's content category, which is what the
> record means by "this is a". It is context only and carries no weight: a
> category says what a site is for, never whether it is dangerous.

> The DNS blocklists (DBL/SURBL) are most accurate when not queried through a
> large public resolver - some refuse open-resolver queries and return a "query
> refused" code, which the app reports rather than treating as a listing.
> Special-use names (RFC 2606/6761: `example.com`, `*.test`, `*.localhost`, …)
> are rejected since they never point at real infrastructure.

## File-hash sources

Accepts MD5, SHA-1, or SHA-256 digests. Works out of the box, **no API key
required**:

| Source           | What it provides                                  |
| ---------------- | ------------------------------------------------- |
| MetaDefender Cloud | Multi-engine AV scan (via Filescan.io)          |
| Team Cymru MHR   | Malware hash registry + AV detection rate         |
| CIRCL hashlookup | Known-file lookup (NSRL known-good / known-bad)   |

Enabled only when an API key is set:

| Source         | Env var                              | What it provides                       |
| -------------- | ------------------------------------ | -------------------------------------- |
| MalwareBazaar  | `THREATFOX_API_KEY` (abuse.ch key)   | Sample metadata, malware family, type  |
| VirusTotal     | `VIRUSTOTAL_API_KEY`                 | Multi-engine AV detection ratio        |
| ThreatFox      | `THREATFOX_API_KEY`                  | IOC intel, malware family (abuse.ch)   |
| URLhaus        | `THREATFOX_API_KEY`                  | Hashes seen as malware payloads        |
| Hybrid Analysis| `HYBRID_ANALYSIS_API_KEY`            | Sandbox detonation verdict             |
| YARAify        | `THREATFOX_API_KEY`                  | Which YARA rules match, and who wrote them |

> A single abuse.ch Auth-Key (`THREATFOX_API_KEY`) enables ThreatFox,
> MalwareBazaar, URLhaus, and YARAify across all modes.

## Live research

Context rather than scoring: these run alongside the sources above and never
move the risk score. They stream into the Research card one at a time.

All three work without any key.

| Lane            | What it provides                                        |
| --------------- | ------------------------------------------------------- |
| URLScan         | Recent public scans and their screenshots                |
| Wayback Machine | Recent captures, viewable in place, and first-seen year  |
| crt.sh          | Certificates and subdomains from CT logs                 |

## Getting started

```bash
cp .env.example .env.local   # fill in the Auth.js block; API keys are optional
bun install
bun run dev
```

Open http://localhost:3000. Each checked indicator also has a shareable
permalink at `/check/<indicator>`.

### Sign-in

The app requires Google sign-in with an explicitly authorized personal Gmail
account. Configure `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, and
`ALLOWED_GMAIL_EMAILS` from `.env.example`.

1. Generate `AUTH_SECRET` with `openssl rand -base64 33`.
2. In Google Cloud Console, configure the OAuth application with an **External**
   audience. Create an OAuth web application client under Credentials; use its
   client ID and secret for `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.
3. Register the exact callback URIs for your environments:
   `http://localhost:3000/api/auth/callback/google` and
   `https://<production-domain>/api/auth/callback/google`. If the OAuth app is
   in Testing mode, add the permitted Gmail accounts as Google test users.
4. Set `ALLOWED_GMAIL_EMAILS` to a comma-separated list of the exact Gmail
   addresses returned by Google, for example `owner@gmail.com,teammate@gmail.com`.
   The check requires Google's `email_verified` claim, rejects Workspace accounts,
   and fails closed when the list is unset, empty or invalid. It also rechecks
   the list on page, metadata, and API requests, so removed accounts lose access.
5. For Vercel, add these four variables to the deployment environment you use,
   remove the obsolete `ALLOWED_GOOGLE_HD` variable, and redeploy. Rotate
   `AUTH_SECRET` during migration to invalidate all pre-migration sessions.
   Keep real OAuth secrets and email allowlists out of the Git repository.

### Deployment readiness

Use a Vercel project connected to this repository. Install with
`bun install --frozen-lockfile --ignore-scripts`, run `bun run typecheck`,
`bun run lint`, `bun run test`, and `bun run build`. Set the four required
environment variables in Vercel **before** merging or deploying; a blank allowlist
denies everyone. Run `bun run check:deploy-env` with the intended environment
(or `bun --env-file=.env.local scripts/check-deploy-env.mjs`) to check configuration
without printing credentials. This checks presence and shape only, not OAuth validity.

API credential names and provider signup links are in [.env.example](.env.example).
Use your own credentials and observe each provider's terms, quotas and permissions.
A keyless deployment can still perform public-source IP, domain and hash lookups;
credential-gated providers are skipped until configured. API failures, access
denials and timeouts must be treated as unavailable, not as evidence an indicator
is safe. The DNS-based blocklists may not permit queries from shared/serverless
resolvers; test them from the actual deployed host. Quad9 uses its official
HTTPS DNS endpoint rather than requiring outbound port 53.

After deploying, verify Google sign-in from an allowed and a non-allowed account,
test IP/domain/hash lookups, and check source status in `/api/sources`. Do not
make the project public merely to work around OAuth or unavailable providers.

If you reach the app through a tunnel or reverse proxy (ngrok, for example)
rather than on `localhost` or Vercel, also set `AUTH_TRUST_HOST=true`, and add
that host's `/api/auth/callback/google` to the OAuth client. Without it Auth.js
rejects the request as an untrusted host, and since that failure is a failure to
read the session, every page redirects to sign-in and sign-in never completes.

## API

- `GET  /api/check?ip=8.8.8.8` - normalized result for an IP
- `POST /api/check` with body `{ "ip": "8.8.8.8" }`
- `GET  /api/check-domain?domain=example.org` - normalized result for a domain
- `POST /api/check-domain` with body `{ "domain": "example.org" }`
- `GET  /api/check-hash?hash=<md5|sha1|sha256>` - normalized result for a hash
- `POST /api/check-hash` with body `{ "hash": "…" }`
- `GET  /api/sources` - registered IP sources and whether each is enabled
- `GET  /api/sources?type=domain` (or `?type=hash`) - sources for that mode

Add `?refresh=1` (GET) or `{ "refresh": true }` (POST) to bypass the cache and
re-query every source. A POST sent with `Accept: application/x-ndjson` streams
per-source progress as newline-delimited JSON (`start` / `source` / `done` /
`error` events) so the UI can fill in results as they land.

Each source is normalized into `{ status, score (0-100), malicious, summary,
categories, details, raw }`. The aggregate risk score weights the worst signal
while rewarding consensus; any definitive malicious listing sets a floor.

## Architecture

All three indicator types share one normalized model and one execution path.

```
lib/ip.ts                  IPv4 parsing + scope detection
lib/domain.ts              Domain parsing + reserved-name detection
lib/hash.ts                Hash parsing + algorithm detection
lib/ioc.ts                 Refang + auto-detect (ip | domain | hash)
lib/ti/types.ts            Normalized data model (shared by all modes)
lib/ti/http.ts             fetch helpers (timeout-aware)
lib/ti/orchestrate.ts      runSource / runAll / mergeFields (shared)
lib/ti/aggregate.ts        Risk scoring + verdict (shared)
lib/ti/route-handler.ts    makeIndicatorRoute: shared GET/POST + streaming
lib/ti/cache.ts            Upstash Redis cache (optional)
lib/ti/history.ts          Per-indicator reputation timeline (optional)
lib/ti/sources/*           One adapter per IP source
lib/ti/domain/sources/*    One adapter per domain source
lib/ti/hash/sources/*      One adapter per file-hash source
lib/ti/{registry,check}.ts                IP source list + orchestrator
lib/ti/domain/{registry,check}.ts         Domain source list + orchestrator
lib/ti/hash/{registry,check}.ts           Hash source list + orchestrator
app/api/{check,check-domain,check-hash}/  Route handlers (built from the factory)
app/check/[ioc]/                          Unified result page + permalink
components/Checker/                        UI (single auto-detecting input)
```

Every source implements the same `TiSource` interface. To add one: drop an
adapter in the matching `sources/` directory and register it in that mode's
`registry.ts` (`lib/ti/registry.ts` for IP, `lib/ti/domain/registry.ts` for
domain, `lib/ti/hash/registry.ts` for hash). Mirror an existing adapter such as
`lib/ti/sources/feodo.ts`: honor the `AbortSignal`, return `{ status, error }`
instead of throwing, and set a `weight` reflecting how authoritative the source
is for maliciousness (context-only sources use `0`).
