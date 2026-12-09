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

All methods see the same snapshot. No method sees anything after the snapshot.

## Metrics

- Recall and precision of the "dying" flag against the outcome.
- AUC of the model's probability (and of 100 − GT Score).
- Brier score of the model's probability.
- Survival among tokens Sellby labelled "Holding up" (probability < 0.50), next to the base rate.

## Model

- Logistic regression per age bucket on 24 point-in-time features from the pool and token-info endpoints (liquidity, valuation vs liquidity, one-hour volume, buy/sell counts and wallets, price changes, holder concentration, creator holding, GT Score, authorities, LP removals, age, venue).
- Trained only on snapshots taken **before** the window opens, with a time-ordered 20 % holdout.
- The "tokens like this" sell-by line uses the 100 nearest past snapshots of the same age; it is shown to users but is not part of the scored comparison.

## Window

Snapshots taken from **2026-12-11 00:00 UTC** to **2026-12-14 12:00 UTC** (3.5 days). Outcomes are final 24 hours after each snapshot, so the last one lands on 2026-12-15 12:00 UTC.

## Commitments on Solana

- Before the window: `sellby:v1:model:<sha256 of models/v1.json>:thr:0.80/0.50:window:2026-12-11T00/2026-12-14T12`
- Every hour of the window: `sellby:v1:hour:<YYYY-MM-DDTHH>:n:<count>:root:<Merkle root>` over that hour's eval snapshots — each leaf is the SHA-256 of `{pool, mint, takenAt, featuresSha256, p, label}`. An hour's root is posted within minutes of the hour closing, so every prediction is on chain about 23 hours before its outcome exists.

Anyone can recompute the model hash from `models/v1.json` and each hour's Merkle root from the exported snapshots (`eval/results/snapshots-<date>.jsonl`) with `pnpm verify`.

## What we will publish whatever happens

The full scorecard JSON, including the cases where a checklist or the GT Score beats Sellby, and the count of snapshots still waiting for an outcome.
