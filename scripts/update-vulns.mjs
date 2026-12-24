/**
 * Refreshes what the note AI knows of exploited vulnerabilities (CISA KEV) and
 * attack techniques (MITRE ATT&CK) from the official files.
 *
 *   bun scripts/update-vulns.mjs                                  # download
 *   bun scripts/update-vulns.mjs kev.json enterprise.json ics.json # local copies
 */
import { readFileSync, writeFileSync } from "node:fs";

const SOURCES = [
  "https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json",
  "https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/enterprise-attack/enterprise-attack.json",
  "https://raw.githubusercontent.com/mitre-attack/attack-stix-data/master/ics-attack/ics-attack.json",
];
const local = process.argv.slice(2);
const read = async (source, i) => {
  if (local[i]) return JSON.parse(readFileSync(local[i], "utf8"));
  const res = await fetch(source);
  if (!res.ok) throw new Error(`${source}: ${res.status}`);
  return res.json();
};
const [kev, ...matrices] = await Promise.all(SOURCES.map(read));

/** The name without the vendor, the product and the word "Vulnerability". */
const kindOf = (v) =>
  [v.vendorProject, v.product]
    .reduce((text, part) => text.replace(part, ""), v.vulnerabilityName)
    .replace(/\bVulnerabilit(?:y|ies)\b/, "")
    .replace(/\s+/g, " ")
    .trim();
const rows = kev.vulnerabilities
  .map((v) => [v.cveID, v.vendorProject.trim(), v.product.trim(), kindOf(v), v.dateAdded, v.knownRansomwareCampaignUse === "Known" ? 1 : 0])
  .sort((a, b) => b[4].localeCompare(a[4]) || a[0].localeCompare(b[0]));
const lines = (list) => `[\n${list.map((r) => JSON.stringify(r)).join(",\n")}\n]`;
writeFileSync("note-ai/kev.json", `{"released":${JSON.stringify(kev.dateReleased.slice(0, 10))},"rows":${lines(rows)}}\n`);

const techniques = new Map();
for (const o of matrices.flatMap((m) => m.objects)) {
  if (o.type !== "attack-pattern" || o.revoked || o.x_mitre_deprecated) continue;
  const id = o.external_references.find((r) => r.source_name.startsWith("mitre")).external_id;
  techniques.set(id, [id, o.name, o.kill_chain_phases.map((p) => p.phase_name).join(",")]);
}
const version = matrices[0].objects.find((o) => o.type === "x-mitre-collection").x_mitre_version;
const sorted = [...techniques.values()].sort((a, b) => a[0].localeCompare(b[0]));
writeFileSync("note-ai/attack.json", `{"version":${JSON.stringify(version)},"rows":${lines(sorted)}}\n`);
console.log(`${rows.length} exploited CVEs (${kev.dateReleased.slice(0, 10)}), ${sorted.length} techniques (ATT&CK ${version})`);
