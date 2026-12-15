# Reviewing Sellby in five minutes

Everything below runs against the live server. Checking tokens needs no wallet and no account.

## 1. See a verdict (1 minute)

1. Install the APK from the [latest release](https://github.com/RaYYeR220/sellby/releases/latest): `sellby-arm64.apk` for a phone (Seeker included), `sellby-universal.apk` for an Android emulator.
2. Open Sellby. Under **New on Solana** are tokens launched in the last six hours that still held $5,000 or more half an hour in. Tap one.
3. The verdict appears in about three seconds: the label, the sell-by line, the 100 nearest past tokens as dots that die at their real times, and the reasons. Tap any number to see the CoinGecko response it came from (endpoint, time, SHA-256 of the body).

To try the share flow: in X, Telegram or a browser, share a pump.fun, DEX Screener, Birdeye or Solscan link (or a screenshot that shows a token address) and pick Sellby.

## 2. Use it with a wallet (2 minutes)

1. Open **You** and tap **Connect wallet**. Any Mobile Wallet Adapter wallet works; on a Seeker the native **Sign in with Seeker** button appears. Signing in moves no funds.
2. On a verdict, tap **Pass**. Your wallet signs a short message with the mint, price and time; the pass shows up in **Ledger**, where it will later count as avoided or missed.
3. **Holdings** lists what the wallet holds (CoinGecko wallet balances). Switch a token on to get an exit alarm when its pool starts draining.

**Buy** and **Sell all** build real Jupiter swaps on mainnet and are signed and sent by your wallet, so they spend real funds. **Unlock with 500 SKR** sends a real SKR transfer.

## 3. Check the claims (2 minutes)

- The test is fixed in [`eval/PREREGISTRATION.md`](eval/PREREGISTRATION.md): universe, outcome, methods compared, window (2026-12-11 00:00 to 2026-12-14 12:00 UTC). The final numbers, including where the model is weak and what the server outage cost, are in [`eval/RESULTS.md`](eval/RESULTS.md); every call behind them is in [`eval/results/`](eval/results/).
- The live scorecard and every on-chain commitment, each linked to Solscan: **https://getsellby.vercel.app/scorecard**
- Recompute the commitments yourself:

  ```sh
  cd server && pnpm install && pnpm verify
  ```

- The server's tests: `cd server && pnpm test`.

## Where each judging line is answered

| Judging line | Where to look |
|---|---|
| Usefulness | The share-to-verdict flow on a phone; the exit alarm; the ledger counting misses as well as avoided losses |
| CoinGecko data at work | [README: How CoinGecko API is used](README.md#how-coingecko-api-is-used); the receipts behind every number in a verdict; the recorder that builds the model from CoinGecko's new-pool stream |
| Execution | The APK; [README: Run it](README.md#run-it); `pnpm test` |
| Solana integration | Sign-In With Solana, wallet-signed passes, Jupiter swaps signed in the user's wallet, Seeker Genesis Token check, SKR payment, SPL Memo commitments ([README: How Solana is used](README.md#how-solana-is-used)) |
| Design and demo | The app; https://getsellby.vercel.app |
