import { randomBytes } from "node:crypto";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { CgBudgetExceeded, CgRateLimited, CgUnavailable, type Cg } from "../cg/client.ts";
import { num } from "../cg/types.ts";
import { buildSwap, WSOL } from "../chain/jupiter.ts";
import { parsePassMessage, verifyWalletSignature } from "../chain/pass.ts";
import type { Rpc } from "../chain/rpc.ts";
import { buildSkrInvoiceTx, PRO_DAYS, PRO_PRICE_SKR, SKR_MINT, verifySkrPayment } from "../chain/skr.ts";
import type { Siws } from "../chain/siws.ts";
import {
  ConfirmBody,
  DeviceBody,
  PassBody,
  ResolveBody,
  SiwsBody,
  SwapBody,
  type Commitment,
  type HoldingsResponse,
  type Label,
  type LedgerResponse,
  type ProStatus,
  type SessionResponse,
  type SwapBuildResponse,
} from "../contract.ts";
import type { Db } from "../db/db.ts";
import { MIN_RESERVE_USD, type Scorecard } from "../eval/scorecard.ts";
import { resolve } from "../resolve/resolve.ts";
import type { VerdictService } from "../verdict/service.ts";
import { ATTRIBUTION } from "../verdict/verdict.ts";
import type { Watcher } from "../watch/watcher.ts";
import type { Sessions } from "./session.ts";

export const FREE_WATCHES = 3;
export const PASS_STAKE_USD = 20;
const PASS_MAX_AGE_MS = 10 * 60e3;

export interface AppDeps {
  db: Db;
  cg: Cg;
  verdicts: VerdictService;
  siws: Siws;
  sessions: Sessions;
  watcher: Watcher;
  rpc: Rpc;
  serverWallet: string;
  siwsDomain: string;
  scorecard: () => Scorecard | null;
  sgtMints: (wallet: string) => Promise<string[]>;
  fetch?: typeof fetch;
  now?: () => number;
}

class HttpError extends Error {
  constructor(readonly status: 400 | 401 | 402 | 404 | 409 | 422 | 503, readonly body: Record<string, unknown>) {
    super(String(body.error ?? status));
  }
}

const iso = (ms: number) => new Date(ms).toISOString();

export function createApp(d: AppDeps) {
  const now = d.now ?? Date.now;
  const doFetch = d.fetch ?? fetch;
  const app = new Hono();

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json(err.body, err.status);
    if (err instanceof z.ZodError) return c.json({ error: "bad_request", issues: err.issues.map((i) => i.message) }, 400);
    if (err instanceof CgRateLimited || err instanceof CgBudgetExceeded) return c.json({ error: "busy", hint: "Market data is busy. Try again in a minute." }, 503);
    if (err instanceof CgUnavailable) return c.json({ error: "unavailable", hint: err.message }, 503);
    console.error(err);
    return c.json({ error: "internal" }, 500);
  });

  const body = async <T>(c: Context, schema: z.ZodType<T>): Promise<T> => schema.parse(await c.req.json().catch(() => ({})));

  function wallet(c: Context): string {
    const w = d.sessions.verify(c.req.header("authorization")?.replace(/^Bearer\s+/i, ""));
    if (!w) throw new HttpError(401, { error: "sign_in_required" });
    return w;
  }

  function proStatus(w: string): ProStatus {
    const u = d.db.getUser(w);
    const active = Boolean(u?.pro_until && Date.parse(u.pro_until) > now());
    return { active, until: u?.pro_until ?? null, via: active ? ((u?.pro_via as "sgt" | "skr") ?? null) : null };
  }

  async function prices(mints: string[]): Promise<Record<string, number | null>> {
    const out: Record<string, number | null> = {};
    const uniq = [...new Set(mints)];
    for (let i = 0; i < uniq.length; i += 30) {
      const r = await d.cg.tokenPrices(uniq.slice(i, i + 30));
      for (const [k, v] of Object.entries(r.data.data.attributes.token_prices)) out[k] = num(v);
    }
    return out;
  }

  app.get("/v1/health", (c) => c.json({ ok: true, publicMode: d.cg.publicMode, creditsToday: d.cg.creditsUsedToday(), watching: d.watcher.size() }));

  app.post("/v1/resolve", async (c) => {
    const { text } = await body(c, ResolveBody);
    return c.json(await resolve(d.cg, text, now()));
  });

  app.get("/v1/verdict/:mint", async (c) => {
    const mint = c.req.param("mint");
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) throw new HttpError(400, { error: "not_a_solana_mint" });
    return c.json(await d.verdicts.verdict(mint, c.req.query("pool") || undefined));
  });

  app.get("/v1/recent", (c) => c.json({ items: d.db.recentVerdicts(40), attribution: ATTRIBUTION }));

  // New tokens worth a look: launched in the last 6 hours and still holding $5k+ at 30 minutes (the scorecard's universe).
  app.get("/v1/fresh", (c) => {
    const since = new Date(now() - 6 * 3600e3).toISOString();
    const items = d.db.freshLaunches(since, MIN_RESERVE_USD, 20).map((r) => ({
      mint: r.mint, pool: r.pool, symbol: r.symbol, name: r.name, dex: r.dex, createdAt: r.created_at,
      reserveUsdAt30m: r.reserve_usd, priceUsdAt30m: r.price_usd,
      // The call the model made at 30 minutes: the same prediction that goes into the hourly on-chain commitment.
      labelAt30m: (r.label as Label | null) ?? null, pAt30m: r.p ?? null,
    }));
    return c.json({ items, attribution: ATTRIBUTION });
  });

  // ---- auth ----
  app.get("/v1/auth/siws-payload", (c) => c.json(d.siws.payload(d.siwsDomain)));

  app.post("/v1/auth/siws", async (c) => {
    const { input, result } = await body(c, SiwsBody);
    const v = d.siws.verify(input as never, result);
    if (!v.ok) throw new HttpError(401, { error: "bad_signature", hint: v.reason });
    d.db.upsertUser(v.wallet, now());
    let sgtMint: string | null = null;
    try {
      for (const m of await d.sgtMints(v.wallet)) {
        const owner = d.db.sgtMintOwner(m);
        if (!owner || owner === v.wallet) {
          sgtMint = m;
          break;
        }
      }
    } catch {
      sgtMint = null;
    }
    if (sgtMint) d.db.setPro(v.wallet, "2099-01-01T00:00:00.000Z", "sgt", sgtMint);
    const res: SessionResponse = { session: d.sessions.issue(v.wallet), wallet: v.wallet, pro: proStatus(v.wallet), sgt: { holder: Boolean(sgtMint), mint: sgtMint } };
    return c.json(res);
  });

  app.get("/v1/me", (c) => {
    const w = wallet(c);
    return c.json({ wallet: w, pro: proStatus(w), watches: d.db.watchesFor(w) });
  });

  // ---- passes and ledger ----
  app.post("/v1/pass", async (c) => {
    const w = wallet(c);
    const b = await body(c, PassBody);
    const parsed = parsePassMessage(b.message);
    if (!parsed || parsed.mint !== b.mint) throw new HttpError(422, { error: "bad_message" });
    if (Math.abs(now() - Date.parse(parsed.at)) > PASS_MAX_AGE_MS) throw new HttpError(422, { error: "stale_message" });
    if (!(await verifyWalletSignature(w, b.message, b.signature))) throw new HttpError(401, { error: "bad_signature" });
    const symbol = d.verdicts.last(b.mint)?.symbol || null;
    try {
      const id = d.db.insertPass({ wallet: w, mint: b.mint, symbol, price_usd: parsed.priceUsd, at: parsed.at, signature: b.signature, message: b.message });
      return c.json({ id, mint: b.mint, symbol, priceUsd: parsed.priceUsd, at: parsed.at, signature: b.signature });
    } catch {
      throw new HttpError(409, { error: "already_recorded" });
    }
  });

  app.get("/v1/ledger", async (c) => {
    const w = wallet(c);
    const passes = d.db.passesFor(w);
    const now$ = passes.length ? await prices(passes.map((p) => p.mint)) : {};
    let avoided = 0;
    let missed = 0;
    const entries = passes.map((p) => {
      const nowPrice = now$[p.mint] ?? null;
      const changePct = nowPrice === null || p.price_usd <= 0 ? null : (nowPrice / p.price_usd - 1) * 100;
      let outcome: LedgerResponse["entries"][number]["outcome"] = "unknown";
      if (changePct !== null) {
        if (changePct <= -5) {
          outcome = "avoided";
          avoided += (PASS_STAKE_USD * -changePct) / 100;
        } else if (changePct >= 5) {
          outcome = "missed";
          missed += (PASS_STAKE_USD * changePct) / 100;
        } else outcome = "flat";
      }
      return { id: p.id, mint: p.mint, symbol: p.symbol, priceUsd: p.price_usd, at: p.at, signature: p.signature, nowPriceUsd: nowPrice, changePct, outcome };
    });
    const res: LedgerResponse = { stakeUsd: PASS_STAKE_USD, entries, avoidedUsd: Math.round(avoided * 100) / 100, missedUsd: Math.round(missed * 100) / 100, attribution: ATTRIBUTION };
    return c.json(res);
  });

  // ---- holdings and watches ----
  app.get("/v1/holdings", async (c) => {
    const w = wallet(c);
    const watched = new Set(d.db.watchesFor(w));
    const r = await d.cg.walletBalances(w);
    const items = r.data.data.attributes.balances
      .filter((b) => b.token_type !== "native" && (num(b.value_usd) ?? 0) >= 0.5)
      .map((b) => ({
        mint: b.address,
        symbol: b.symbol,
        name: b.name,
        amount: num(b.balance) ?? 0,
        valueUsd: num(b.value_usd),
        priceUsd: num(b.price_usd),
        watched: watched.has(b.address),
        label: d.verdicts.lastLabel(b.address),
        lastAlarm: (() => {
          const a = d.db.lastAlarmFor(b.address, iso(now() - 86400e3));
          return a ? { kind: a.kind, body: (JSON.parse(a.payload_json) as { body?: string }).body ?? "", at: a.at } : null;
        })(),
      }));
    const res: HoldingsResponse = { wallet: w, totalUsd: num(r.data.data.attributes.total_value_usd), items, attribution: ATTRIBUTION };
    return c.json(res);
  });

  app.put("/v1/watch/:mint", async (c) => {
    const w = wallet(c);
    const mint = c.req.param("mint");
    const current = d.db.watchesFor(w);
    if (!current.includes(mint) && current.length >= FREE_WATCHES && !proStatus(w).active) {
      throw new HttpError(402, { error: "pro_required", hint: `Free accounts watch up to ${FREE_WATCHES} tokens.` });
    }
    const target = await d.verdicts.target(mint);
    if (!target) throw new HttpError(404, { error: "not_indexed" });
    d.db.setWatch(w, mint, now());
    d.watcher.add(target);
    return c.json({ ok: true, watches: d.db.watchesFor(w) });
  });

  app.delete("/v1/watch/:mint", (c) => {
    const w = wallet(c);
    const mint = c.req.param("mint");
    d.db.unsetWatch(w, mint);
    d.watcher.remove(mint);
    return c.json({ ok: true, watches: d.db.watchesFor(w) });
  });

  app.post("/v1/device", async (c) => {
    const w = wallet(c);
    const { token } = await body(c, DeviceBody);
    d.db.upsertDevice(token, w, now());
    return c.json({ ok: true });
  });

  // ---- swaps ----
  app.post("/v1/swap/build", async (c) => {
    const w = wallet(c);
    const b = await body(c, SwapBody);
    const px = await prices([b.mint, WSOL]);
    const tokenPrice = px[b.mint] ?? null;
    const solPrice = px[WSOL] ?? null;
    const decimals = await d.rpc.decimals(b.mint);
    let inputMint: string;
    let outputMint: string;
    let amountRaw: bigint;
    let inUsd: number | null;
    if (b.side === "buy") {
      if (!b.amountUsd || !solPrice) throw new HttpError(400, { error: "amount_required" });
      inputMint = WSOL;
      outputMint = b.mint;
      amountRaw = BigInt(Math.floor((b.amountUsd / solPrice) * 1e9));
      inUsd = b.amountUsd;
    } else {
      const bal = await d.rpc.tokenBalanceRaw(w, b.mint);
      if (bal === 0n) throw new HttpError(422, { error: "nothing_to_sell" });
      const frac = b.fraction ?? 1;
      amountRaw = frac >= 1 ? bal : (bal * BigInt(Math.round(frac * 1e6))) / 1_000_000n;
      inputMint = b.mint;
      outputMint = WSOL;
      inUsd = tokenPrice === null ? null : (Number(amountRaw) / 10 ** decimals) * tokenPrice;
    }
    const s = await buildSwap({ wallet: w, inputMint, outputMint, amountRaw: amountRaw.toString() }, doFetch);
    let gap: number | null = null;
    if (b.side === "buy" && tokenPrice) {
      const tokensOut = Number(s.quote.outAmount) / 10 ** decimals;
      if (tokensOut > 0) gap = ((b.amountUsd! / tokensOut) / tokenPrice - 1) * 100;
    } else if (b.side === "sell" && inUsd && solPrice) {
      const usdOut = (Number(s.quote.outAmount) / 1e9) * solPrice;
      gap = (1 - usdOut / inUsd) * 100;
    }
    const res: SwapBuildResponse = {
      txBase64: s.txBase64,
      side: b.side,
      inAmount: s.quote.inAmount,
      outAmount: s.quote.outAmount,
      priceImpactPct: Number(s.quote.priceImpactPct) * 100,
      route: s.route,
      gapVsCoinGeckoPct: gap === null ? null : Math.round(gap * 100) / 100,
      coingeckoPriceUsd: tokenPrice,
    };
    return c.json(res);
  });

  // ---- Pro via SKR ----
  app.post("/v1/pro/invoice", async (c) => {
    const w = wallet(c);
    const invoiceId = randomBytes(8).toString("hex");
    d.db.createInvoice(invoiceId, w, (PRO_PRICE_SKR * 1_000_000n).toString(), now());
    const latest = await d.rpc.latestBlockhash();
    const txBase64 = await buildSkrInvoiceTx(w, d.serverWallet, invoiceId, latest);
    const skr = (await prices([SKR_MINT]))[SKR_MINT] ?? null;
    return c.json({ invoiceId, txBase64, amountSkr: Number(PRO_PRICE_SKR), skrPriceUsd: skr });
  });

  app.post("/v1/pro/confirm", async (c) => {
    const w = wallet(c);
    const b = await body(c, ConfirmBody);
    const inv = d.db.getInvoice(b.invoiceId);
    if (!inv || inv.wallet !== w) throw new HttpError(404, { error: "unknown_invoice" });
    if (inv.paid_sig) return c.json({ pro: proStatus(w) });
    const tx = await d.rpc.parsedTransaction(b.signature);
    const v = verifySkrPayment(tx, b.invoiceId, d.serverWallet, w);
    if (!v.ok) throw new HttpError(422, { error: "payment_not_verified", hint: v.reason });
    try {
      d.db.markInvoicePaid(b.invoiceId, b.signature, now());
    } catch {
      throw new HttpError(409, { error: "signature_already_used" });
    }
    const cur = d.db.getUser(w)?.pro_until;
    const from = Math.max(now(), cur ? Date.parse(cur) : 0);
    d.db.setPro(w, iso(from + PRO_DAYS * 86400e3), "skr");
    return c.json({ pro: proStatus(w) });
  });

  // ---- proof ----
  app.get("/v1/scorecard", (c) => {
    const s = d.scorecard();
    return s ? c.json(s) : c.json({ error: "not_ready", hint: "The scorecard appears once the evaluation window has outcomes." }, 404);
  });

  app.get("/v1/commitments", (c) => {
    const list: Commitment[] = d.db.commitments().map((x) => ({
      kind: x.kind,
      payload: x.payload,
      txSig: x.tx_sig,
      explorer: x.tx_sig ? `https://solscan.io/tx/${x.tx_sig}` : null,
      at: x.at,
    }));
    return c.json({ items: list, serverWallet: d.serverWallet });
  });

  return app;
}
