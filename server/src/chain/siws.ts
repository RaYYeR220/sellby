import { randomBytes } from "node:crypto";
import { getBase58Decoder, getBase58Encoder } from "@solana/kit";
import { verifySignIn } from "@solana/wallet-standard-util";
import type { SolanaSignInInput } from "@solana/wallet-standard-features";

export interface SiwsResult {
  /** Wallet public key, base64 (MWA) or base58. */
  publicKey: string;
  signedMessage: string; // base64
  signature: string; // base64
}

const NONCE_TTL_MS = 10 * 60e3;

function bytesFromKey(k: string): Uint8Array {
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(k)) {
    return Uint8Array.from(getBase58Encoder().encode(k));
  }
  return Uint8Array.from(Buffer.from(k, "base64"));
}

export function createSiws(now: () => number = Date.now) {
  const nonces = new Map<string, number>();

  function sweep() {
    const t = now();
    for (const [n, exp] of nonces) if (exp < t) nonces.delete(n);
  }

  return {
    payload(domain: string): SolanaSignInInput {
      sweep();
      const nonce = randomBytes(12).toString("hex");
      nonces.set(nonce, now() + NONCE_TTL_MS);
      return {
        domain,
        statement: "Sign in to Sellby. This costs nothing and moves no funds.",
        nonce,
        issuedAt: new Date(now()).toISOString(),
        expirationTime: new Date(now() + NONCE_TTL_MS).toISOString(),
        chainId: "solana:mainnet",
        version: "1",
      };
    },

    /** Verifies the signed SIWS message and consumes the nonce. Returns the base58 wallet on success. */
    verify(input: SolanaSignInInput, result: SiwsResult): { ok: true; wallet: string } | { ok: false; reason: string } {
      sweep();
      if (!input.nonce || !nonces.has(input.nonce)) return { ok: false, reason: "unknown or expired nonce" };
      const publicKey = bytesFromKey(result.publicKey);
      if (publicKey.length !== 32) return { ok: false, reason: "bad public key" };
      const wallet = getBase58Decoder().decode(publicKey);
      const output = {
        account: { address: wallet, publicKey, chains: ["solana:mainnet"] as const, features: [] as const },
        signedMessage: Uint8Array.from(Buffer.from(result.signedMessage, "base64")),
        signature: Uint8Array.from(Buffer.from(result.signature, "base64")),
      };
      let ok = false;
      try {
        ok = verifySignIn(input, output as never);
      } catch {
        ok = false;
      }
      if (!ok) return { ok: false, reason: "signature does not match the sign-in request" };
      nonces.delete(input.nonce);
      return { ok: true, wallet };
    },
  };
}

export type Siws = ReturnType<typeof createSiws>;
