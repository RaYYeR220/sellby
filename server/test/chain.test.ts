import { describe, expect, it } from "vitest";
import { generateKeyPair, getAddressFromPublicKey, getBase58Decoder, signBytes, getTransactionDecoder, getBase64Encoder } from "@solana/kit";
import { createSignInMessage } from "@solana/wallet-standard-util";
import { merkleProof, merkleRoot, sha256Hex, verdictLeaf, verifyProof } from "../src/chain/merkle.ts";
import { parsePassMessage, passMessage, verifyWalletSignature } from "../src/chain/pass.ts";
import { createSiws } from "../src/chain/siws.ts";
import { buildSkrInvoiceTx, invoiceMemo, PRO_PRICE_RAW, SKR_MINT, verifySkrPayment, type ParsedTx } from "../src/chain/skr.ts";
import { dayMemo, modelMemo } from "../src/chain/memo.ts";
import { buildSwap } from "../src/chain/jupiter.ts";

const hp = (a: string, b: string) => sha256Hex(Buffer.concat([Buffer.from(a, "hex"), Buffer.from(b, "hex")]));

describe("merkle", () => {
  const l = ["a", "b", "c"].map((x) => sha256Hex(x));
  it("root of one leaf is the leaf; of three pairs the odd one with itself", () => {
    expect(merkleRoot([l[0]!])).toBe(l[0]);
    expect(merkleRoot(l)).toBe(hp(hp(l[0]!, l[1]!), hp(l[2]!, l[2]!)));
  });
  it("proofs verify for every leaf and fail for a tampered one", () => {
    const leaves = ["a", "b", "c", "d", "e"].map((x) => sha256Hex(x));
    const root = merkleRoot(leaves);
    leaves.forEach((leaf, i) => expect(verifyProof(leaf, merkleProof(leaves, i), root)).toBe(true));
    expect(verifyProof(sha256Hex("z"), merkleProof(leaves, 1), root)).toBe(false);
  });
  it("leaf hash is stable", () => {
    const v = { mint: "M", pool: "P", createdAt: "t", label: "likely_dead", p: 0.9, modelHash: "h" };
    expect(verdictLeaf(v)).toBe(verdictLeaf({ ...v }));
    expect(verdictLeaf({ ...v, p: 0.91 })).not.toBe(verdictLeaf(v));
  });
});

async function keypair() {
  const kp = await generateKeyPair();
  return { kp, address: String(await getAddressFromPublicKey(kp.publicKey)) };
}

describe("pass signatures", () => {
  it("verifies a signed pass and rejects an edited price", async () => {
    const { kp, address } = await keypair();
    const msg = passMessage("EntVFCpvvVkYhRbnHcbeKLfoyivKJi9nG7ALLQCNNT8", 0.0000456, "2026-12-09T10:00:00.000Z");
    const sig = getBase58Decoder().decode(await signBytes(kp.privateKey, new TextEncoder().encode(msg)));
    expect(await verifyWalletSignature(address, msg, sig)).toBe(true);
    expect(await verifyWalletSignature(address, msg.replace("0.0000456", "0.5"), sig)).toBe(false);
    expect(parsePassMessage(msg)).toEqual({ mint: "EntVFCpvvVkYhRbnHcbeKLfoyivKJi9nG7ALLQCNNT8", priceUsd: 0.0000456, at: "2026-12-09T10:00:00.000Z" });
    expect(parsePassMessage("hello")).toBeNull();
  });
});

describe("siws", () => {
  it("accepts a correctly signed sign-in once and rejects nonce reuse", async () => {
    const { kp, address } = await keypair();
    const siws = createSiws(() => Date.parse("2026-12-09T10:00:00Z"));
    const input = siws.payload("sellby.app");
    const msg = createSignInMessage({ ...input, domain: input.domain!, address });
    const sig = await signBytes(kp.privateKey, msg);
    const result = { publicKey: address, signedMessage: Buffer.from(msg).toString("base64"), signature: Buffer.from(sig).toString("base64") };
    const first = siws.verify(input, result);
    expect(first).toEqual({ ok: true, wallet: address });
    expect(siws.verify(input, result).ok).toBe(false);
  });
  it("rejects a signature over a different message", async () => {
    const { kp, address } = await keypair();
    const siws = createSiws();
    const input = siws.payload("sellby.app");
    const other = createSignInMessage({ ...input, domain: input.domain!, address, statement: "something else" });
    const sig = await signBytes(kp.privateKey, other);
    const r = siws.verify(input, { publicKey: address, signedMessage: Buffer.from(other).toString("base64"), signature: Buffer.from(sig).toString("base64") });
    expect(r.ok).toBe(false);
  });
});

describe("SKR payments", () => {
  const server = "CbLotf8nU88p6KVtxWH1uLk2fWcLPpLV6JGQJofyzCJG";
  const payer = "EntVFCpvvVkYhRbnHcbeKLfoyivKJi9nG7ALLQCNNT8";
  const bal = (owner: string, amount: bigint) => ({ accountIndex: 0, mint: SKR_MINT, owner, uiTokenAmount: { amount: String(amount) } });
  const tx = (over: Partial<{ memo: string; gained: bigint; spentBy: string; err: unknown }> = {}): ParsedTx => ({
    meta: {
      err: over.err ?? null,
      preTokenBalances: [bal(server, 0n), bal(over.spentBy ?? payer, 1000n * 10n ** 6n)],
      postTokenBalances: [bal(server, over.gained ?? PRO_PRICE_RAW), bal(over.spentBy ?? payer, 1000n * 10n ** 6n - (over.gained ?? PRO_PRICE_RAW))],
      logMessages: [],
    },
    transaction: { message: { instructions: [{ program: "spl-memo", parsed: over.memo ?? invoiceMemo("inv1") }] } },
  });
  it("accepts a correct payment", () => expect(verifySkrPayment(tx(), "inv1", server, payer).ok).toBe(true));
  it("rejects wrong memo, short amount, failed tx, another payer", () => {
    expect(verifySkrPayment(tx({ memo: invoiceMemo("inv2") }), "inv1", server, payer).ok).toBe(false);
    expect(verifySkrPayment(tx({ gained: PRO_PRICE_RAW - 1n }), "inv1", server, payer).ok).toBe(false);
    expect(verifySkrPayment(tx({ err: { InstructionError: [1, "x"] } }), "inv1", server, payer).ok).toBe(false);
    expect(verifySkrPayment(tx({ spentBy: server }), "inv1", server, payer).ok).toBe(false);
    expect(verifySkrPayment(null, "inv1", server, payer).ok).toBe(false);
  });
  it("builds a decodable unsigned invoice transaction", async () => {
    const b64 = await buildSkrInvoiceTx(payer, server, "inv1", { blockhash: "EETubP5AKHgjPAhzPAFcb8BAY1hMH639CWCFTqi3hq1k", lastValidBlockHeight: 1n });
    const tx = getTransactionDecoder().decode(getBase64Encoder().encode(b64));
    expect(Object.keys(tx.signatures)).toEqual([payer]);
  });
});

describe("memo text", () => {
  it("formats model and day commitments", () => {
    expect(modelMemo("ab".repeat(32), { likelyDead: 0.8, coinFlip: 0.5 }, { from: "2026-12-11T00:00:00Z", to: "2026-12-14T12:00:00Z" })).toBe(
      `sellby:v1:model:${"ab".repeat(32)}:thr:0.80/0.50:window:2026-12-11T00/2026-12-14T12`,
    );
    expect(dayMemo("2026-12-11", 1234, "ff")).toBe("sellby:v1:day:2026-12-11:n:1234:root:ff");
  });
});

describe("jupiter", () => {
  it("quotes then builds a swap for the user's wallet", async () => {
    const calls: Array<{ url: string; body?: string }> = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), body: init?.body as string | undefined });
      if (String(url).includes("/quote")) {
        return new Response(JSON.stringify({ inputMint: "A", outputMint: "B", inAmount: "1", outAmount: "2", otherAmountThreshold: "2", priceImpactPct: "0.01", slippageBps: 300, routePlan: [{ swapInfo: { label: "Pump.fun Amm" } }] }));
      }
      return new Response(JSON.stringify({ swapTransaction: "AQID", lastValidBlockHeight: 9 }));
    }) as typeof fetch;
    const r = await buildSwap({ wallet: "W", inputMint: "A", outputMint: "B", amountRaw: "1" }, f);
    expect(calls[0]!.url).toContain("restrictIntermediateTokens=true");
    expect(JSON.parse(calls[1]!.body!).userPublicKey).toBe("W");
    expect(r).toMatchObject({ txBase64: "AQID", route: ["Pump.fun Amm"] });
  });
});
