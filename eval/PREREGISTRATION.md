# Pre-registration: does Sellby call dying tokens better than a rug checklist?

This file fixes the evaluation **before** its outcomes exist. The model file's SHA-256, the thresholds and the window below are written to Solana mainnet as an SPL Memo before the window opens, so none of them can be changed after the results come in. The memo transaction is linked in [`PROOF.md`](../PROOF.md).

## Question

When a new Solana token is 30 minutes old, can a model built only from CoinGecko market data say which tokens will be dead a day later, and does it do better than the checks people use today?

## Universe

- Every Solana pool that CoinGecko reports as a new DEX pool or a launchpad graduation (`OnchainNewToken` stream, `launchpad_graduated` and `dex_new`; bonding-curve pools excluded) during the window.
- Snapshot taken at **30 minutes** after the pool was created (the other age buckets — 2 h, 6 h, 24 h — are reported separately).
- Only tokens with **at least $5,000 of liquidity** at the snapshot. Pools that are already empty at 30 minutes are trivially dead and would flatter every method.

## Outcome ("dead")

24 hours after the snapshot, the token is **dead** if either:

- its price is at or below **10 %** of the snapshot price, or
- its pool holds **less than $1,000**.

Prices and reserves come from CoinGecko's onchain pool endpoint at the checkpoint (`/onchain/networks/solana/pools/multi/...`).

## Methods compared

| Method | Flags a token as dying when |
|---|---|
| **Sellby** | the model's probability is **≥ 0.80** (label "Likely dead") |
| Authority checklist | mint authority or freeze authority is still live |
| Full checklist | authority checklist, or top-10 holders > 30 %, or creator holds > 10 % |
| GT Score | CoinGecko's GT Score is below 75 |
| Always trap | always |

All methods see the same snapshot. No method sees anything after the snapshot. The checklists and the GT Score need CoinGecko's token-info endpoint, which Sellby reads at the 30-minute and 24-hour snapshots, so they are compared at those ages only; at 2 h and 6 h Sellby is compared with the base rate.

## Metrics

- Recall and precision of the "dying" flag against the outcome.
- AUC of the model's probability (and of 100 − GT Score).
- Brier score of the model's probability.
- Survival among tokens Sellby labelled "Holding up" (probability < 0.50), next to the base rate.

## Model

- Logistic regression per age bucket on 24 point-in-time features from the pool and token-info endpoints (liquidity, valuation vs liquidity, one-hour volume, buy/sell counts and wallets, price changes, holder concentration, creator holding, GT Score, authorities, LP removals, age, venue).
- Trained only on snapshots taken **before** the window opens, with a time-ordered 20 % holdout.
- Trained only on snapshots inside the universe (at least $5,000 in the pool at the snapshot). The rule fixed beforehand was to train either on every recorded pool or on the universe only, whichever scored better on the universe in the backtest below; the universe-only model had the higher AUC and the lower Brier score at 30 minutes (0.937 and 0.088, against 0.915 and 0.102), so it was chosen. The thresholds stayed at the values above.
- The "tokens like this" sell-by line uses the 100 nearest past snapshots of the same age; it is shown to users but is not part of the scored comparison.

### The frozen model

- File: [`server/models/v1.json`](../server/models/v1.json), SHA-256 `e43a08cb5fb4654c35baf3ce231fb208dc0d381f75928b4bf881be0767912a62` (computed over the file's canonical JSON without its own `sha256` field).
- Trained on snapshots from 2026-12-08 to 2026-12-10 19:04 UTC whose 24-hour outcome was known.

| Age | Snapshots | Dead within 24 h | Holdout AUC |
|---|---|---|---|
| 30 min | 1,176 | 63.5 % | 0.936 |
| 2 h | 521 | 38.4 % | 0.885 |
| 6 h | 370 | 27.6 % | 0.894 |
| 24 h | 79 | 10.1 % | small sample |

- Committed on Solana mainnet on 2026-12-10 at 19:06 UTC, before the window: [`41yAJ524…L11Pu9`](https://solscan.io/tx/41yAJ5244Z7gK3CaqtkfSKyjegx3x251tKAR2GRzya8nQdpg7PT7nJmZauUbckHxLX135vtEoH63qjDLuvL11Pu9), memo `sellby:v1:model:e43a08cb…2a62:thr:0.80/0.50:window:2026-12-11T00/2026-12-14T12`.

## Backtest before the window

The same comparison, run on data recorded before the window: the first 80 % of snapshots (by time) to train, the last 20 % to test, tested on the universe only. Output: [`backtest-v1.json`](backtest-v1.json), reproduced with `pnpm backtest`.

At 30 minutes, 244 test tokens, 64.8 % of them dead a day later:

| Method | Flags | Recall | Precision | AUC |
|---|---|---|---|---|
| **Sellby** (p ≥ 0.80) | 54.9 % | 79.1 % | 93.3 % | 0.937 |
| Authority checklist | 0 % | 0 % | — | — |
| Full checklist | 10.7 % | 4.4 % | 26.9 % | — |
| GT Score below 75 | 99.6 % | 99.4 % | 64.6 % | 0.283 |
| Always trap | 100 % | 100 % | 64.8 % | — |

Of the 74 test tokens Sellby called *Holding up*, 89.2 % were still alive a day later, against 35.2 % of all test tokens. Mint and freeze authority were revoked on every test token, so the authority checklist passed them all.

This is a backtest on three days of data. The scored result is the window below.

## Window

Snapshots taken from **2026-12-11 00:00 UTC** to **2026-12-14 12:00 UTC** (3.5 days). Outcomes are final 24 hours after each snapshot, so the last one lands on 2026-12-15 12:00 UTC.

## Commitments on Solana

- Before the window: `sellby:v1:model:<sha256 of models/v1.json>:thr:0.80/0.50:window:2026-12-11T00/2026-12-14T12`
- Every hour of the window: `sellby:v1:hour:<YYYY-MM-DDTHH>:n:<count>:root:<Merkle root>` over that hour's eval snapshots — each leaf is the SHA-256 of `{pool, mint, takenAt, featuresSha256, p, label}`. An hour's root is posted within minutes of the hour closing, so every prediction is on chain about 23 hours before its outcome exists.

Anyone can recompute the model hash from `server/models/v1.json` and each hour's Merkle root from the exported snapshots (`eval/results/snapshots-<date>.jsonl`) with `cd server && pnpm verify`.

## What we will publish whatever happens

The full scorecard JSON, including the cases where a checklist or the GT Score beats Sellby, and the count of snapshots still waiting for an outcome.
