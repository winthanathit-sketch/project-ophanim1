import type { SourceFinding, TiSource } from "../../types";
import { dohQuery, RESOLVERS, type DohResponse } from "../../dns/doh";

// Quad9 provides RFC 8484 wire-format DoH on its official HTTPS endpoint.
// HTTPS also works on platforms where outbound DNS port 53 is unavailable.
const QUAD9_DOH = "https://dns.quad9.net/dns-query";

export type Outcome = "resolves" | "nxdomain" | "nodata" | "error";

/** A filtering verdict is valid only when the control resolves and Quad9
 * explicitly returns NXDOMAIN. Failed queries and NOERROR/NODATA are not
 * evidence that a domain is blocked or clean. */
export function quad9Verdict(quad9: Outcome, control: Outcome): SourceFinding {
  const details = { quad9, control };
  if (quad9 === "error" || control === "error") {
    return { status: "error", error: "One or both DNS resolvers failed; no verdict obtained.", details };
  }
  if (control === "resolves" && quad9 === "nxdomain") {
    return {
      status: "ok", malicious: true, score: 80, categories: ["dns-blocked"],
      summary: "On Quad9 protective-DNS blocklist: the control resolver returns A records but Quad9 returns NXDOMAIN.",
      details,
    };
  }
  if (quad9 === "resolves" && control === "resolves") {
    return { status: "ok", score: 0, summary: "Not on Quad9's blocklist. Both resolvers returned A records.", details };
  }
  return { status: "ok", summary: "Inconclusive: DNS answers do not establish a Quad9 verdict.", details };
}

/** RFC 1035 DNS question: ID zero, recursion desired, one IN/A question. */
export function dnsQuestion(domain: string): Buffer {
  const labels = domain.replace(/\.$/, "").split(".").map((label) => Buffer.from(label, "ascii"));
  if (labels.some((label) => label.length === 0 || label.length > 63)) throw new Error("Invalid DNS label");
  const name = Buffer.concat([...labels.flatMap((label) => [Buffer.from([label.length]), label]), Buffer.from([0])]);
  if (name.length > 255) throw new Error("Invalid DNS name");
  return Buffer.concat([Buffer.from([0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]), name, Buffer.from([0, 1, 0, 1])]);
}

/** Skip an encoded DNS name without following pointers, with strict bounds. */
function skipName(packet: Buffer, start: number): number {
  let pos = start;
  while (pos < packet.length) {
    const size = packet[pos++];
    if (size === 0) return pos;
    if ((size & 0xc0) === 0xc0 && pos < packet.length) return pos + 1;
    if (size > 63) break;
    pos += size;
  }
  throw new Error("Malformed DNS name");
}

/** Read only what matters for an A-query result: RCODE and real IN/A answers. */
export function wireOutcome(packet: Buffer): Outcome {
  try {
    if (packet.length < 12 || packet.readUInt16BE(0) !== 0 || packet.readUInt16BE(4) !== 1) return "error";
    const flags = packet.readUInt16BE(2);
    // Response bit, standard query opcode, and no truncation.
    if (!(flags & 0x8000) || (flags & 0x7a00)) return "error";
    const rcode = flags & 15;
    const questionEnd = skipName(packet, 12);
    if (packet.readUInt16BE(questionEnd) !== 1 || packet.readUInt16BE(questionEnd + 2) !== 1) return "error";
    if (rcode === 3) return "nxdomain";
    if (rcode !== 0) return "error";
    let pos = questionEnd + 4;
    let hasAddress = false;
    for (let i = 0; i < packet.readUInt16BE(6); i++) {
      pos = skipName(packet, pos);
      const type = packet.readUInt16BE(pos);
      const klass = packet.readUInt16BE(pos + 2);
      const length = packet.readUInt16BE(pos + 8);
      pos += 10 + length;
      if (pos > packet.length) return "error";
      if (type === 1 && klass === 1 && length === 4) hasAddress = true;
    }
    return hasAddress ? "resolves" : "nodata";
  } catch {
    return "error";
  }
}

export function jsonOutcome(data: DohResponse | null): Outcome {
  if (data?.Status === 3) return "nxdomain";
  if (data?.Status !== 0) return "error";
  return (data.Answer ?? []).some((answer) => answer.type === 1 && answer.data) ? "resolves" : "nodata";
}

async function queryQuad9(domain: string, signal: AbortSignal): Promise<Outcome> {
  try {
    const response = await fetch(`${QUAD9_DOH}?dns=${dnsQuestion(domain).toString("base64url")}`, {
      signal, cache: "no-store", headers: { Accept: "application/dns-message" },
    });
    if (!response.ok || !response.headers.get("content-type")?.startsWith("application/dns-message")) return "error";
    return wireOutcome(Buffer.from(await response.arrayBuffer()));
  } catch {
    return "error";
  }
}

async function queryControl(domain: string, signal: AbortSignal): Promise<Outcome> {
  try {
    return jsonOutcome(await dohQuery(RESOLVERS.cloudflare, domain, "A", signal, true));
  } catch {
    return "error";
  }
}

export const quad9Source: TiSource = {
  meta: {
    id: "quad9", name: "Quad9", url: "https://quad9.net", category: "blocklist",
    requiresKey: false, weight: 0.8, timeoutMs: 12_000,
  },
  isEnabled: () => true,
  async check(domain, signal): Promise<SourceFinding> {
    const [quad9, control] = await Promise.all([queryQuad9(domain, signal), queryControl(domain, signal)]);
    return quad9Verdict(quad9, control);
  },
};
