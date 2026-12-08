export const JUP_BASE = "https://lite-api.jup.ag/swap/v1";
export const WSOL = "So11111111111111111111111111111111111111112";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export interface SwapQuote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  priceImpactPct: string;
  slippageBps: number;
  routePlan?: Array<{ swapInfo?: { label?: string } }>;
}

export interface SwapBuild {
  txBase64: string;
  quote: SwapQuote;
  route: string[];
  lastValidBlockHeight?: number;
}

export async function quote(
  p: { inputMint: string; outputMint: string; amountRaw: string; slippageBps?: number },
  doFetch: typeof fetch = fetch,
): Promise<SwapQuote> {
  const qs = new URLSearchParams({
    inputMint: p.inputMint,
    outputMint: p.outputMint,
    amount: p.amountRaw,
    slippageBps: String(p.slippageBps ?? 300),
    restrictIntermediateTokens: "true",
  });
  const r = await doFetch(`${JUP_BASE}/quote?${qs}`);
  if (!r.ok) throw new Error(`no route (${r.status})`);
  return (await r.json()) as SwapQuote;
}

/** Quote + unsigned swap transaction for the user's wallet to sign through MWA. */
export async function buildSwap(
  p: { wallet: string; inputMint: string; outputMint: string; amountRaw: string; slippageBps?: number },
  doFetch: typeof fetch = fetch,
): Promise<SwapBuild> {
  const q = await quote(p, doFetch);
  const r = await doFetch(`${JUP_BASE}/swap`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      quoteResponse: q,
      userPublicKey: p.wallet,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 500_000, priorityLevel: "high" } },
    }),
  });
  if (!r.ok) throw new Error(`swap build failed (${r.status})`);
  const j = (await r.json()) as { swapTransaction: string; lastValidBlockHeight?: number };
  return {
    txBase64: j.swapTransaction,
    quote: q,
    route: (q.routePlan ?? []).map((s) => s.swapInfo?.label ?? "?"),
    lastValidBlockHeight: j.lastValidBlockHeight,
  };
}
