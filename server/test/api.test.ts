import { describe, expect, it } from "vitest";
import { generateKeyPair, getAddressFromPublicKey, getBase58Decoder, signBytes } from "@solana/kit";
import { createApp, type AppDeps } from "../src/http/app.ts";
import { openDb } from "../src/db/db.ts";
import { createSessions } from "../src/http/session.ts";
import { createSiws } from "../src/chain/siws.ts";
import { passMessage } from "../src/chain/pass.ts";
import { createVerdictService } from "../src/verdict/service.ts";
import { CgNotFound, type Cg } from "../src/cg/client.ts";
import type { Watcher } from "../src/watch/watcher.ts";
import type { Rpc } from "../src/chain/rpc.ts";

const NOW = Date.parse("2026-12-09T10:00:00Z");
const MINT = "EntVFCpvvVkYhRbnHcbeKLfoyivKJi9nG7ALLQCNNT8";
const POOL = "DPZVPMyfLsHhiseiZ1s8bhiPu6xz4nK4HYZ3oybwA9QG";
const receipt = { id: "r", endpoint: "e", url: "u", fetchedAt: "t", bodySha256: "h" };
const nf = async () => {
  throw new CgNotFound("nf", 404);
};

function harness(cgOver: Partial<Cg> = {}) {
  const db = openDb(":memory:");
  const cg = {
    publicMode: true,
    pool: nf, poolsMulti: nf, tokenInfo: nf, tokenPools: nf, poolTrades: nf, liquidityEvents: nf, topHolders: nf,
    searchPools: nf, newPools: nf, walletBalances: nf, tokenPrices: nf, simplePrice: nf, creditsUsedToday: () => 0,
    ...cgOver,
  } as Cg;
  const sessions = createSessions("test-secret", () => NOW);
  const added: string[] = [];
  const watcher = { add: (t: { mint: string }) => added.push(t.mint), remove: () => {}, size: () => added.length } as unknown as Watcher;
  const verdicts = createVerdictService({ cg, db, model: () => ({ artifact: null, neighbors: () => [] }), now: () => NOW });
  const deps: AppDeps = {
    db, cg, verdicts, siws: createSiws(() => NOW), sessions, watcher, rpc: {} as Rpc,
    serverWallet: "CbLotf8nU88p6KVtxWH1uLk2fWcLPpLV6JGQJofyzCJG", siwsDomain: "sellby.vercel.app",
    scorecard: () => null, sgtMints: async () => [], now: () => NOW,
  };
  return { app: createApp(deps), db, sessions, added };
}

const pool = {
  id: `solana_${POOL}`,
  type: "pool",
  attributes: {
    address: POOL, name: "MPX / SOL", pool_created_at: "2026-12-09T09:30:00Z", base_token_price_usd: "0.0001", fdv_usd: "100000",
    market_cap_usd: null, reserve_in_usd: "20000", price_change_percentage: { h1: "-20" },
    transactions: { h1: { buys: 10, sells: 30, buyers: 8, sellers: 25 } }, volume_usd: { h1: "5000" },
  },
  relationships: { base_token: { data: { id: `solana_${MINT}`, type: "token" } }, dex: { data: { id: "pumpswap", type: "dex" } } },
};

describe("api", () => {
  it("resolves a pump.fun link", async () => {
    const { app } = harness({ tokenPools: async () => ({ data: { data: [pool], included: [{ id: `solana_${MINT}`, type: "token", attributes: { symbol: "MPX", name: "Monkeypox" } }] }, receipt }) as never });
    const r = await app.request("/v1/resolve", { method: "POST", body: JSON.stringify({ text: `https://pump.fun/coin/${MINT}` }), headers: { "content-type": "application/json" } });
    expect(await r.json()).toMatchObject({ status: "ok", mint: MINT, pool: POOL, symbol: "MPX" });
  });

  it("answers not_indexed (200) for a token CoinGecko doesn't know", async () => {
    const { app } = harness();
    const r = await app.request(`/v1/verdict/${MINT}`);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ status: "not_indexed" });
  });

  it("returns an unrated verdict without a model, with receipts and attribution", async () => {
    const { app } = harness({ tokenPools: async () => ({ data: { data: [pool] }, receipt }) as never });
    const r = await app.request(`/v1/verdict/${MINT}`);
    const j = (await r.json()) as { status: string; verdict: { label: string; attribution: string; reasons: unknown[] } };
    expect(j.status).toBe("ok");
    expect(j.verdict.label).toBe("unrated");
    expect(j.verdict.attribution).toBe("Data by CoinGecko API");
    expect(j.verdict.reasons.length).toBeGreaterThan(0);
  });

  it("rejects a bad mint and protected routes without a session", async () => {
    const { app } = harness();
    expect((await app.request("/v1/verdict/0xabc")).status).toBe(400);
    expect((await app.request("/v1/pass", { method: "POST", body: "{}" })).status).toBe(401);
    expect((await app.request("/v1/ledger")).status).toBe(401);
  });

  it("caps free accounts at 3 watches", async () => {
    const { app, db, sessions } = harness({ tokenPools: async () => ({ data: { data: [pool] }, receipt }) as never });
    const auth = { authorization: `Bearer ${sessions.issue("W1")}` };
    for (const m of ["A1111111111111111111111111111111", "B1111111111111111111111111111111", "C1111111111111111111111111111111"]) db.setWatch("W1", m, NOW);
    const r = await app.request(`/v1/watch/${MINT}`, { method: "PUT", headers: auth });
    expect(r.status).toBe(402);
    expect(await r.json()).toMatchObject({ error: "pro_required" });
  });

  it("records a signed pass and computes the ledger", async () => {
    const kp = await generateKeyPair();
    const wallet = String(await getAddressFromPublicKey(kp.publicKey));
    const { app, sessions } = harness({
      tokenPrices: async () => ({ data: { data: { attributes: { token_prices: { [MINT]: "0.1" } } } }, receipt }) as never,
    });
    const auth = { authorization: `Bearer ${sessions.issue(wallet)}`, "content-type": "application/json" };
    const message = passMessage(MINT, 1, new Date(NOW - 60e3).toISOString());
    const signature = getBase58Decoder().decode(await signBytes(kp.privateKey, new TextEncoder().encode(message)));
    const p = await app.request("/v1/pass", { method: "POST", headers: auth, body: JSON.stringify({ mint: MINT, message, signature }) });
    expect(p.status).toBe(200);
    const again = await app.request("/v1/pass", { method: "POST", headers: auth, body: JSON.stringify({ mint: MINT, message, signature }) });
    expect(again.status).toBe(409);
    const l = (await (await app.request("/v1/ledger", { headers: auth })).json()) as { avoidedUsd: number; entries: Array<{ outcome: string }> };
    expect(l.avoidedUsd).toBe(45);
    expect(l.entries[0]!.outcome).toBe("avoided");
  });

  it("rejects a stale pass message", async () => {
    const kp = await generateKeyPair();
    const wallet = String(await getAddressFromPublicKey(kp.publicKey));
    const { app, sessions } = harness();
    const message = passMessage(MINT, 1, new Date(NOW - 60 * 60e3).toISOString());
    const signature = getBase58Decoder().decode(await signBytes(kp.privateKey, new TextEncoder().encode(message)));
    const r = await app.request("/v1/pass", {
      method: "POST",
      headers: { authorization: `Bearer ${sessions.issue(wallet)}`, "content-type": "application/json" },
      body: JSON.stringify({ mint: MINT, message, signature }),
    });
    expect(r.status).toBe(422);
  });
});
