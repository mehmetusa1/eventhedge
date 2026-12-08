# EventHedge

### Your perp is one headline away from liquidation. Hedge it with the event itself.

Leveraged traders get wiped out by events: a price crash, a hack, a rate decision. Prediction markets price exactly those events, but they live in a different product from the perp. EventHedge puts them side by side and turns the hedge into **one click on Solana**.

## How it works

1. **Bring your position.** Enter the leveraged perp you hold on any venue (side, entry, leverage, collateral). EventHedge works with the position you already have; there is nothing to migrate.
2. **Pick the event.** Choose a live [pm-AMM](https://predict-pm-amm.dev) market, for example "SOL below $50 by Dec 31".
3. **See the hedge before you pay for it.** EventHedge sizes the outcome tokens that cover your loss if the event hits, and shows a side-by-side PnL table: event happens / does not happen, with and without the hedge.
4. **One click, one transaction.** The hedge is a real `swap` on the pm-AMM program, signed from your wallet, with an Explorer link on success.

## Why it is built on Solana and pm-AMM

- Sub-cent fees and fast finality make a hedge worth buying even on a small position.
- pm-AMM gives continuous, always-on prices for outcome tokens, so the hedge is priced by a live curve with no order book to wait on.
- pm-AMM is the engine of the product: every hedge is a swap against the pm-AMM program (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`) on devnet.

## Live demo setup

- Network: Solana **devnet**, with a project mock-USDC (`D7UnqtxQHARgVUHCq6LysVYNBYRDad1E33vu6K3utYHK`). A built-in faucet button hands out test tokens, so anyone can try the full flow with a wallet.
- Three demo markets run on the real pm-AMM program, seeded with liquidity. They are created and resolved by the project author (pm-AMM resolves through the market creator).
- Roadmap: plug the position input into live perp venues as they expose devnet access, and add rule-based auto-hedging when a market's probability crosses a threshold.

## Built during the hackathon

All code in this repository was written during the hackathon window. It builds on the open-source `@pm-amm/sdk` (MIT).

## Run it

```bash
cd app
npm install
npm run dev
```
