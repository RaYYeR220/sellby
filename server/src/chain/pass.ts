import { address, getBase58Encoder, getPublicKeyFromAddress, verifySignature, type SignatureBytes } from "@solana/kit";

export function passMessage(mint: string, priceUsd: number, atIso: string): string {
  return `Sellby pass\nmint: ${mint}\nprice: ${priceUsd}\nat: ${atIso}`;
}

export function parsePassMessage(message: string): { mint: string; priceUsd: number; at: string } | null {
  const m = /^Sellby pass\nmint: ([1-9A-HJ-NP-Za-km-z]{32,44})\nprice: ([0-9.eE+-]+)\nat: (\S+)$/.exec(message);
  if (!m) return null;
  const priceUsd = Number(m[2]);
  if (!Number.isFinite(priceUsd) || Number.isNaN(Date.parse(m[3]!))) return null;
  return { mint: m[1]!, priceUsd, at: m[3]! };
}

/** Ed25519 check that `wallet` signed exactly `message`. */
export async function verifyWalletSignature(wallet: string, message: string | Uint8Array, signatureB58: string): Promise<boolean> {
  try {
    const key = await getPublicKeyFromAddress(address(wallet));
    const sig = getBase58Encoder().encode(signatureB58) as SignatureBytes;
    if (sig.length !== 64) return false;
    const bytes = typeof message === "string" ? new TextEncoder().encode(message) : message;
    return await verifySignature(key, sig, bytes);
  } catch {
    return false;
  }
}
