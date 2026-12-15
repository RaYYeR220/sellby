# Results: does Sellby call dying tokens better than a rug checklist?

The test fixed in [`PREREGISTRATION.md`](PREREGISTRATION.md) ran from **2026-12-11 00:00 to 2026-12-14 12:00 UTC** with the frozen model `e43a08cb…` (committed on Solana before the window). Every outcome was known by 2026-12-15 12:00 UTC. The numbers below come from [`results/scorecard-final.json`](results/scorecard-final.json) (what the server reports) and [`results/scorecard-variants.json`](results/scorecard-variants.json) (the same, with and without the late checks described below).

**3,002 calls** on tokens with at least $5,000 in the pool at 30 minutes were committed on chain, hour by hour, in 70 Merkle roots, plus 14 empty hours during the outage. `cd server && pnpm verify` recomputes every root from [`results/`](results/) and finds all of them on chain.

## At 30 minutes old (the headline)

2,638 tokens scored; 65.9 % were dead 24 hours later (price at or below 10 % of the snapshot, or under $1,000 in the pool).

| Method | Flags | Recall | Precision | AUC |
|---|---|---|---|---|
| **Sellby** (Likely dead, p ≥ 0.80) | 61.9 % | 85.2 % | 90.6 % | 0.888 |
| Authority checklist | 0.0 % | 0.0 % | — | — |
| Full checklist | 41.6 % | 37.6 % | 59.5 % | — |
| GT Score below 75 | 98.1 % | 97.8 % | 65.7 % | 0.355 |
| Always trap | 100 % | 100 % | 65.9 % | — |

- When Sellby said *Likely dead*, 90.6 % of those tokens were dead a day later, and it caught 85.2 % of all the tokens that died.
- When Sellby said *Holding up*, 85.8 % of those 675 tokens were still trading a day later, against 34.1 % of all tokens.
- The authority checklist flagged none of the 2,638 tokens: mint and freeze authority were revoked on every one.
- The full checklist's precision (59.5 %) is below the share of tokens that died (65.9 %): flagging the same number of tokens at random would have been right more often.
- CoinGecko's GT Score ranks these tokens worse than chance (AUC 0.355); below 75 it flags 98.1 % of them.
- Brier score of Sellby's probability: 0.115.

## At other ages

The checklists and the GT Score need CoinGecko's token-info endpoint, which Sellby reads at 30 minutes and 24 hours, so at 2 and 6 hours Sellby is compared with always calling a trap.

**2 hours:** 1,261 tokens, 31.5 % dead a day later; *Holding up* survived 84.7 % of 776.

| Method | Flags | Recall | Precision | AUC |
|---|---|---|---|---|
| **Sellby** (Likely dead, p ≥ 0.80) | 18.5 % | 48.1 % | 82.0 % | 0.828 |
| Always trap | 100 % | 100 % | 31.5 % | — |

**6 hours:** 945 tokens, 17.4 % dead a day later; *Holding up* survived 90.5 % of 634.

| Method | Flags | Recall | Precision | AUC |
|---|---|---|---|---|
| **Sellby** (Likely dead, p ≥ 0.80) | 8.6 % | 25.6 % | 51.9 % | 0.795 |
| Always trap | 100 % | 100 % | 17.4 % | — |

**24 hours:** 1,089 tokens, 6.6 % dead a day later; *Holding up* survived 95.6 % of 930.

| Method | Flags | Recall | Precision | AUC |
|---|---|---|---|---|
| **Sellby** (Likely dead, p ≥ 0.80) | 11.7 % | 41.7 % | 23.6 % | 0.598 |
| Authority checklist | 0.0 % | 0.0 % | — | — |
| Full checklist | 80.4 % | 37.5 % | 3.1 % | — |
| GT Score below 75 | 98.0 % | 87.5 % | 5.9 % | 0.302 |
| Always trap | 100 % | 100 % | 6.6 % | — |

At 24 hours the model is weak: AUC 0.598. It was trained on 79 tokens of that age, because the recorder had only been running for two days when it was frozen. Its *Likely dead* calls were still right 23.6 % of the time, against 6.6 % for calling every token a trap.

## Interruptions

Neither changed the model, its thresholds or any recorded call. Details and transaction links in [`PROOF.md`](../PROOF.md#interruptions-during-the-window).

1. **Dec 11, 00:00 to 01:23 UTC:** the RPC provider's quota ran out and the first hour's memo went on chain 23 minutes late, almost a day before its outcomes.
2. **Dec 13, 13:26 UTC to Dec 14, 04:12 UTC:** the hosting account's billing lapsed and the server stopped. No tokens were recorded in those hours. 364 tokens called on Dec 12 between 13:28 and 21:42 UTC lost their 24-hour outcome and are left out above. The 11 calls made on Dec 13 between 13:00 and 13:26 were committed at 03:46 UTC on Dec 14, still before their outcomes.

The outage also made the 24-hour check late, by up to six hours, for tokens called on Dec 12 21:45 to Dec 13 03:35 UTC. Leaving those 204 tokens out barely moves the headline:

| At 30 minutes | Tokens | Recall | Precision | AUC |
|---|---|---|---|---|
| All scored tokens | 2,638 | 85.2 % | 90.6 % | 0.888 |
| Without the late checks | 2,434 | 84.8 % | 90.3 % | 0.886 |

## What this shows, and what it doesn't

- It shows that on 3.5 days of new Solana tokens, picked by a rule fixed in advance and scored by a rule fixed in advance, a model built from CoinGecko market data separated the tokens that died from the ones that lived far better than the checks people use.
- It is one market, one week of December 2026. The model was trained on the two and a half days just before the test, on the same kind of tokens; a different week could look different.
- "Dead" is a 24-hour rule. A token alive at 24 hours can still die on day two.
- The universe is tokens that still had $5,000 in the pool 30 minutes in. Pools already emptied by then are left out, because every method would call them correctly.
- Precision and recall are measured on calls Sellby made automatically for every new token, not on tokens users chose to check.
