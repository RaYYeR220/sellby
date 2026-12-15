# Sellby

**Every token has a sell-by date.** Share a brand-new Solana token to Sellby and in about three seconds it shows how long the 100 tokens most like it lasted, why, and what you could still get out of the pool. Then you pass or buy, and Sellby keeps watching what you hold.

Live site and scorecard: **https://getsellby.vercel.app** · Android APK: [latest release](https://github.com/RaYYeR220/sellby/releases/latest) · Demo (2:56): https://youtu.be/8Qpq6X23aTA · Data by [CoinGecko API](https://www.coingecko.com/en/api)

**In a pre-registered test on 2,638 new Solana tokens, when Sellby said *Likely dead* at 30 minutes old it was right 90.6% of the time and caught 85.2% of the tokens that died a day later. The mint-and-freeze rug checklist flagged none of them.** Model committed on Solana before the test, every call committed hourly; [results](eval/RESULTS.md).

Built from scratch for CoinGecko × Superteam's Long Tail hackathon, December 2026.

![The home screen with new Solana launches and Sellby's call at 30 minutes; a verdict with the 100 nearest past tokens as dots](docs/screenshots/app.png)

## Why

The usual rug checklist asks whether the mint and freeze authorities are revoked, whether LP is burned and who holds the top 10. Every pump.fun graduate passes the first two by construction: mint and freeze were revoked on all 111 graduates we checked. And CoinGecko's top-10 figure counts the pool's own vault as a holder, so the third flags nearly everything. A checklist that passes every token can't tell you which one dies tonight.

Sellby measures instead. It records every new Solana pool from CoinGecko's stream, snapshots it at 30 minutes, 2 hours, 6 hours and a day, and checks what happened to it afterwards. A verdict compares your token with the past tokens that looked most like it at the same age, using only what CoinGecko reported at that moment.

Whether that works better than the checklist is tested in public. The model was fixed before the test window, its fingerprint is written to Solana, and every prediction goes on chain hourly, about a day before anyone knows how those tokens end up. See [How it's checked](#how-its-checked).

## What it does

- **Check.** Share a token from X, Telegram or a browser (links, text or a screenshot), paste a link or an address, scan a QR code, or pick one of the new launches on the home screen. Sellby reads pump.fun, DEX Screener, Birdeye, GeckoTerminal, Jupiter and Solscan links as well as raw mints.
- **Verdict.** One of *Likely dead*, *Coin flip*, *Holding up*, or *Established* (older than a week, or listed on CoinGecko itself). Under it: the sell-by line ("most tokens like this were gone within 3 hours"), the 100 nearest past tokens as dots that die at their real times, the reasons in plain sentences with the number each one rests on, what a rug checklist would say, and how much you could sell before the price drops 5%. Every number links to the CoinGecko response it came from.
- **Pass or buy.** *Pass* signs a short message with your wallet, so your ledger can show later what you avoided and what you missed, both counted the same way. *Buy* builds a Jupiter swap on the server; your wallet signs and sends it.
- **Exit alarms.** Sellby watches the pools of the tokens you hold through CoinGecko's WebSocket stream and liquidity events, and sends a push the moment one starts draining. The alarm opens a fresh verdict with a one-tap sell.
- **Ledger and widget.** Passes, buys and how they turned out, plus a home-screen widget with your last checks.
- **Pro.** Free accounts watch 3 tokens. Seeker Genesis Token holders get Pro free; anyone else can pay 500 SKR for 30 days, verified on chain.

## Screenshots

The release build on live data: the home screen lists new Solana launches with the call Sellby made at 30 minutes; a verdict shows the 100 nearest past tokens, how many were still trading a day later, and the reasons with their CoinGecko sources (above).

![The public scorecard: what happened to tokens after each of Sellby's calls during the test window](docs/screenshots/scorecard.png)

The public scorecard during the test window: each dot is 1% of the tokens behind a call, solid if the token was still trading a day later.

![The landing page with a real verdict on the phone](docs/screenshots/landing.png)

The site replays a real, recent verdict from the live server.

## How CoinGecko API is used

All market data comes from the CoinGecko API (onchain endpoints on `pro-api.coingecko.com`, plus the WebSocket stream).

| Where | Endpoint or channel | What for |
|---|---|---|
| Recorder | WebSocket `OnchainNewToken` (Solana, `launchpad_graduated` and `dex_new`) | Every new pool as it appears |
| Recorder | `/onchain/networks/solana/pools/multi/{pools}` | Snapshots at 30 m, 2 h, 6 h and 24 h, and outcome checkpoints 1, 3, 6, 12 and 24 h later |
| Recorder, verdict | `/onchain/networks/solana/tokens/{mint}/info` | Holder concentration, creator holding, GT Score, mint and freeze authority |
| Recorder, verdict, alarms | `/onchain/networks/solana/pools/{pool}/liquidity_events` | Liquidity added and pulled (PumpSwap and Meteora DAMM v2 pools) |
| Verdict | `/onchain/networks/solana/pools/{pool}`, `/onchain/networks/solana/tokens/{mint}/pools` | Liquidity, valuation, buys and sells, unique traders, price changes |
| Resolver | `/onchain/search/pools` | Tickers and names to pools |
| Holdings | `/onchain/wallets/{owner}/balances`, `/onchain/simple/networks/solana/token_price/{mints}` | What a wallet holds and what it's worth |
| Alarms | WebSocket `OnchainPoolStats`, `OnchainTrade`, `OnchainSimpleTokenPrice` | Watching held pools between REST checks |

Each response is kept as a receipt: endpoint, time and the SHA-256 of the body. Reasons in the app point at the receipt they came from. Without a key the server falls back to the public GeckoTerminal API, which is slower and has no stream.

## How Solana is used

- **Sign-In With Solana** through Mobile Wallet Adapter, or Seeker Connect when the phone is a Seeker. The server issues the nonce and verifies the signed message.
- **Signed passes.** A pass is a wallet-signed message with the mint, price and time. The server verifies the signature before the pass enters the ledger.
- **Swaps.** Buys and exits are Jupiter swaps built by the server and signed and sent by the user's wallet. Sellby never holds keys or funds.
- **SKR and the Seeker Genesis Token.** Pro is unlocked by holding a Seeker Genesis Token (checked on chain) or by a 500 SKR transfer that the server verifies on chain.
- **Commitments.** The model's SHA-256 and each hour's Merkle root of predictions are written to Solana mainnet as SPL Memo transactions from the server's wallet.

## How it's checked

[`eval/PREREGISTRATION.md`](eval/PREREGISTRATION.md) fixes the question, the universe (tokens with at least $5,000 of liquidity 30 minutes after launch), what counts as dead (price at or below 10% of the snapshot, or under $1,000 in the pool, 24 hours later), the methods compared (Sellby, the authority checklist, the full checklist, CoinGecko's GT Score, and always calling it a trap) and the window: **2026-12-11 00:00 to 2026-12-14 12:00 UTC**.

**Results** ([`eval/RESULTS.md`](eval/RESULTS.md)). 2,638 tokens scored at 30 minutes old, 65.9% of them dead a day later:

| Method | Recall | Precision | AUC |
|---|---|---|---|
| **Sellby** (Likely dead) | 85.2% | 90.6% | 0.888 |
| Authority checklist | 0.0% (flagged none) | — | — |
| Full checklist | 37.6% | 59.5% | — |
| GT Score below 75 | 97.8% | 65.7% | 0.355 |
| Always trap | 100% | 65.9% | — |

Tokens Sellby called *Holding up* survived the day 85.8% of the time, against 34.1% of all tokens. The results at 2, 6 and 24 hours, including where the model is weak, are in the results file.

The model's hash went on chain on Dec 10 at 19:06 UTC, before the window, and every hour of the window followed. Two interruptions during the window, including a 15-hour server outage on Dec 13 to 14, are described in [`PROOF.md`](PROOF.md); leaving out the tokens they touched barely moves the numbers.

The live scorecard is at **https://getsellby.vercel.app/scorecard**. To check the commitments yourself:

```sh
cd server
pnpm install
pnpm verify      # recomputes the model hash and each hour's Merkle root and compares them with the memos on chain
```

## Architecture

```mermaid
flowchart LR
  subgraph Phone["Android app"]
    share[Share, paste or scan] --> verdict[Verdict]
    verdict --> pass[Pass: signed message]
    verdict --> buy[Buy: Jupiter swap]
    alarm[Exit alarm] --> exit[Fresh verdict and sell]
  end
  subgraph Server["Sellby server"]
    rec[Recorder] --> db[(Snapshots and outcomes)]
    db --> model[Model and 100 nearest]
    api[HTTP API] --> model
    watch[Watcher] --> fcm[Push]
    commit[Hourly commitments]
  end
  CG[CoinGecko API and stream] --> rec
  CG --> api
  CG --> watch
  api <--> Phone
  fcm --> alarm
  pass --> SOL[(Solana)]
  buy --> SOL
  commit --> SOL
  web[getsellby.vercel.app] --> api
```

- `app/`: the Android app. Expo SDK 58, React Native 0.88, expo-router, Skia for the dots, Mobile Wallet Adapter and Seeker Connect, ML Kit for reading token addresses from screenshots, a home-screen widget.
- `server/`: Node 24 and TypeScript, Hono, `node:sqlite`, `@solana/kit`. The recorder, model and scorecard, the verdict API, the watcher and push sender, and the commitments.
- `web/`: the site, scorecard and share pages, static on Vercel.
- `eval/`: the pre-registration and exported results.

## Run it

**On a phone.** Install the APK from the [latest release](https://github.com/RaYYeR220/sellby/releases/latest). It talks to the live server, and checking tokens needs no wallet. Signing in works with any Mobile Wallet Adapter wallet (Phantom, Solflare, Backpack, or the Seeker's own).

**Server.**

```sh
cd server
cp .env.example .env    # add a CoinGecko API key, or leave it empty for the keyless public API
pnpm install
pnpm test               # 96 tests
pnpm dev                # http://localhost:8080
```

Every variable is described in [`server/.env.example`](server/.env.example).

**App.** Needs the Android SDK and JDK 17 or later.

```sh
node scripts/fetch-fonts.mjs   # General Sans may be embedded but not redistributed, so it is downloaded, not committed
cd app
npm install
npx expo run:android
```

Point `expo.extra.apiBase` in `app/app.json` at your server. Exit alarms need your own `app/google-services.json` from Firebase; without it the app still builds and runs, and alarms just aren't pushed.

## Limits

- Sellby only knows Solana tokens that CoinGecko lists as new pools, and only what CoinGecko reported at each moment. It does not read the chain directly or look at social signals.
- A young pool's reported liquidity can be set by whoever created it. Sellby calls that out when a large pool has almost no traders, but it cannot prove a pool is real.
- Liquidity events cover PumpSwap and Meteora DAMM v2 pools only, because that is what CoinGecko provides.
- Not financial advice. *Holding up* says how similar tokens fared, not what this one will do.

## License

MIT. Data by [CoinGecko API](https://www.coingecko.com/en/api).
