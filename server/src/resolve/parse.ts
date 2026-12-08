export type ParsedSource =
  | "raw"
  | "pump.fun"
  | "dexscreener"
  | "geckoterminal"
  | "birdeye"
  | "jup.ag"
  | "solscan"
  | "gmgn"
  | "axiom"
  | "photon"
  | "cashtag";

export interface ParsedInput {
  kind: "mint" | "pool" | "address" | "ticker";
  value: string;
  source: ParsedSource;
}

/** Mints that are almost never the token someone is asking about. */
export const QUOTE_MINTS = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);

const B58 = "[1-9A-HJ-NP-Za-km-z]";
const ADDR_RE = new RegExp(`(?<![1-9A-HJ-NP-Za-km-z])${B58}{32,44}(?![1-9A-HJ-NP-Za-km-z])`, "g");
const URL_RE = /https?:\/\/[^\s<>"')\]]+/gi;
const CASHTAG_RE = /(?<![\w$])\$([A-Za-z][A-Za-z0-9]{1,14})\b/g;
const EVM_RE = /\b0x[0-9a-fA-F]{40}\b/;

export function isBase58Address(s: string): boolean {
  return new RegExp(`^${B58}{32,44}$`).test(s);
}

export function looksEvm(text: string): boolean {
  return EVM_RE.test(text);
}

function fromUrl(raw: string): ParsedInput | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\./, "").toLowerCase();
  const parts = u.pathname.split("/").filter(Boolean);
  const addr = (p: string | undefined) => (p && isBase58Address(p) ? p : null);

  if (host === "pump.fun" || host.endsWith(".pump.fun")) {
    const a = addr(parts[0] === "coin" ? parts[1] : parts[0]);
    return a ? { kind: "mint", value: a, source: "pump.fun" } : null;
  }
  if (host === "dexscreener.com" && parts[0] === "solana") {
    const a = addr(parts[1]);
    return a ? { kind: "address", value: a, source: "dexscreener" } : null;
  }
  if (host === "geckoterminal.com" && parts[0] === "solana") {
    const a = addr(parts[2]);
    if (!a) return null;
    return { kind: parts[1] === "tokens" ? "mint" : "pool", value: a, source: "geckoterminal" };
  }
  if (host === "birdeye.so") {
    const a = addr(parts[parts.length - 1]);
    return a ? { kind: "mint", value: a, source: "birdeye" } : null;
  }
  if (host === "jup.ag") {
    if (parts[0] === "swap" && parts[1]) {
      const sides = parts[1].split("-").filter((s) => isBase58Address(s) && !QUOTE_MINTS.has(s));
      return sides[0] ? { kind: "mint", value: sides[0], source: "jup.ag" } : null;
    }
    const a = addr(parts[parts.length - 1]);
    return a ? { kind: "mint", value: a, source: "jup.ag" } : null;
  }
  if (host === "solscan.io") {
    const a = addr(parts[1]);
    return a ? { kind: parts[0] === "token" ? "mint" : "address", value: a, source: "solscan" } : null;
  }
  if (host === "gmgn.ai") {
    const a = addr(parts[parts.length - 1]);
    return a ? { kind: "mint", value: a, source: "gmgn" } : null;
  }
  if (host === "axiom.trade") {
    const a = addr(parts[parts.length - 1]);
    return a ? { kind: "pool", value: a, source: "axiom" } : null;
  }
  if (host.startsWith("photon-sol")) {
    const a = addr(parts[parts.length - 1]);
    return a ? { kind: "pool", value: a, source: "photon" } : null;
  }
  return null;
}

/** Pull candidate tokens out of shared text: URLs first, then bare addresses, then cashtags. */
export function parseInput(text: string): ParsedInput[] {
  const out: ParsedInput[] = [];
  const seen = new Set<string>();
  const push = (p: ParsedInput) => {
    const key = p.kind === "ticker" ? `t:${p.value.toUpperCase()}` : p.value;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(p);
  };

  let rest = text;
  for (const m of text.matchAll(URL_RE)) {
    const p = fromUrl(m[0]);
    if (p) push(p);
    rest = rest.replace(m[0], " ");
  }
  rest = rest.replace(new RegExp(EVM_RE.source, "g"), " ");
  for (const m of rest.matchAll(ADDR_RE)) {
    if (QUOTE_MINTS.has(m[0])) continue;
    push({ kind: "address", value: m[0], source: "raw" });
  }
  for (const m of rest.matchAll(CASHTAG_RE)) {
    const t = m[1]!.toUpperCase();
    if (t === "SOL" || t === "USDC" || t === "USDT") continue;
    push({ kind: "ticker", value: t, source: "cashtag" });
  }
  return out;
}
