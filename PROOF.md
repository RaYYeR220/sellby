# Proof

Everything here can be checked on Solana mainnet or recomputed from this repository.

## The model was fixed before the test

- Model file: [`server/models/v1.json`](server/models/v1.json), SHA-256 `e43a08cb5fb4654c35baf3ce231fb208dc0d381f75928b4bf881be0767912a62`.
- Committed on 2026-12-10 at 19:06 UTC, five hours before the window opened: [`41yAJ524…L11Pu9`](https://solscan.io/tx/41yAJ5244Z7gK3CaqtkfSKyjegx3x251tKAR2GRzya8nQdpg7PT7nJmZauUbckHxLX135vtEoH63qjDLuvL11Pu9). Memo: `sellby:v1:model:e43a08cb…2a62:thr:0.80/0.50:window:2026-12-11T00/2026-12-14T12`.
- The question, the universe, the definition of dead, the methods compared, the training choice and the backtest are in [`eval/PREREGISTRATION.md`](eval/PREREGISTRATION.md).

## Every call went on chain within the hour

During the window (2026-12-11 00:00 to 2026-12-14 12:00 UTC) the server posts one memo per hour from its wallet [`CbLotf8n…zCJG`](https://solscan.io/account/CbLotf8nU88p6KVtxWH1uLk2fWcLPpLV6JGQJofyzCJG): `sellby:v1:hour:<hour>:n:<calls>:root:<Merkle root>`. Each leaf is the SHA-256 of one call: pool, mint, time, the SHA-256 of the features the model saw, its probability and its label. A token's outcome is read 24 hours after its call, so each hour's calls are on chain about a day before anyone can know how they turned out.

The list of commitments, each linked to Solscan, is on **https://getsellby.vercel.app/scorecard**. After the window closes, every call of the window is exported from the server into [`eval/results/`](eval/results/), one file per day. To recompute the model hash and every hour's Merkle root from those files and compare them with the memos on chain:

```sh
cd server
pnpm install
pnpm verify
```

## Interruptions during the window

Two things went wrong while the test ran. Neither changed the model, its thresholds or any recorded call.

1. **2026-12-11, 00:00 to 01:23 UTC.** The RPC provider's monthly quota ran out, so the memo for the first hour failed until the server moved to the public Solana RPC. It was posted at 01:23 UTC, 23 minutes late and almost a day before any of its outcomes. Calls were recorded throughout.
2. **2026-12-13 13:26 UTC to 2026-12-14 04:12 UTC (about 15 hours).** Billing on the hosting account lapsed and the server was stopped. The server's address changed when it came back (now `34-179-213-203.sslip.io`; the 1.0.1 APK uses it). During the outage:
   - no tokens were recorded and no calls were made; the empty hours were committed with `n:0` after the restart;
   - the 11 calls made between 13:00 and 13:26 were committed at 03:46 UTC on Dec 14, about nine hours before their outcomes;
   - 364 tokens called on Dec 12 between 13:28 and 21:42 UTC lost their 24-hour outcome, because the check fell inside the outage and more than six hours passed before the server could read it. They are left out of the scorecard;
   - 204 tokens called on Dec 12 21:45 to Dec 13 03:35 UTC had their 24-hour check read up to six hours late. The final results in [`eval/RESULTS.md`](eval/RESULTS.md) give the numbers with and without them.

## Also on chain

Stocktake, the sibling project, commits a SHA-256 of each day's snapshot export the same way, from [`4Rg27wn6…VvySK`](https://solscan.io/account/4Rg27wn6cVm3EfpUZiTwfmVctp5pt4rrPe5HsK6VvySK).
