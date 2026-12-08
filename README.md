# EventHedge

**Hedge the perp position you already hold against a real-world event, in one click, using a Solana prediction market.**

Perp traders get liquidated on big macro/crypto events (a price crash, a hack, a rate decision). Prediction markets price exactly those events, but they live in a different product from the perp. EventHedge connects the two:

1. Enter your leveraged perp position (e.g. 5x long SOL).
2. Pick an event market from [pm-AMM](https://predict-pm-amm.dev) (e.g. "SOL below $X by date").
3. EventHedge computes how many outcome tokens offset your loss if that event happens, and shows a side-by-side PnL table (event happens / does not happen).
4. One click buys the hedge on pm-AMM in a single Solana transaction.

> Status: hackathon build in progress (Solana Foundation "Perps and Prediction Markets" hackathon, Dec 2026).

## Honest scope

- The perp position is **entered manually**. EventHedge does not open it. No perp protocol is CPI-callable on devnet today; the hedge leg is what is real and on-chain.
- Runs on **devnet with mock USDC**. No real funds are involved.
- pm-AMM has no oracle: the market creator resolves the demo markets. Disclosed in the app.
- pm-AMM is core to the product: every hedge is a real `swap` against the pm-AMM program (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`).

## What was built during the hackathon

Everything in this repository was written during the hackathon window. It uses the open-source `@pm-amm/sdk` (MIT) as a dependency.

## Run

```bash
cd app
npm install
npm run dev
```

(Details and demo link to be added at submission.)
