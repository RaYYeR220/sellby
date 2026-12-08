import type { ParsedTx } from "./skr.ts";

/** Minimal JSON-RPC client for the handful of calls the API needs. */
export function createRpc(url: string, doFetch: typeof fetch = fetch) {
  let id = 0;
  async function call<T>(method: string, params: unknown[]): Promise<T> {
    const r = await doFetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
    });
    const j = (await r.json()) as { result?: T; error?: { message: string } };
    if (j.error) throw new Error(`${method}: ${j.error.message}`);
    return j.result as T;
  }
  return {
    async latestBlockhash(): Promise<{ blockhash: string; lastValidBlockHeight: bigint }> {
      const r = await call<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
      return { blockhash: r.value.blockhash, lastValidBlockHeight: BigInt(r.value.lastValidBlockHeight) };
    },
    async decimals(mint: string): Promise<number> {
      const r = await call<{ value: { decimals: number } }>("getTokenSupply", [mint]);
      return r.value.decimals;
    },
    /** Raw token balance of `owner` for `mint` across its token accounts (classic + Token-2022). */
    async tokenBalanceRaw(owner: string, mint: string): Promise<bigint> {
      const r = await call<{ value: Array<{ account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } } }> }>(
        "getTokenAccountsByOwner",
        [owner, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }],
      );
      return r.value.reduce((s, a) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount), 0n);
    },
    async lamports(owner: string): Promise<bigint> {
      const r = await call<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }]);
      return BigInt(r.value);
    },
    async parsedTransaction(signature: string): Promise<ParsedTx | null> {
      return call<ParsedTx | null>("getTransaction", [signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]);
    },
  };
}

export type Rpc = ReturnType<typeof createRpc>;
