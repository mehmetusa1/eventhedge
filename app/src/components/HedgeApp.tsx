"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { estimateSwapOutput } from "@pm-amm/sdk/math";
import type { MarketAccount } from "@pm-amm/sdk";
import {
  buildHedgeTransaction,
  getClient,
  loadBalances,
  loadMarkets,
  refreshSnapshot,
  simulateHedge,
  type HedgeMarket,
  type WalletBalances,
} from "@/lib/chain";
import {
  defaultBadPrice,
  fromMicro,
  hedgeSide,
  isAdversePrice,
  isLiquidatedAt,
  isValidPosition,
  lossIfBad,
  quoteHedge,
  scenarioTable,
  swapDirection,
  toMicroCeil,
  tokensNeeded,
  type OutcomeSide,
} from "@/lib/hedge";
import { badOutcomeFromHint, isTradable, parseNameHint, statusLabel } from "@/lib/market";
import { readableError } from "@/lib/errors";
import { fetchSolPrice, type LivePrice } from "@/lib/price";
import { MIN_SOL_FOR_TX } from "@/lib/config";
import { num, price, usd } from "@/lib/format";
import PositionPanel, { toPosition, type PositionForm } from "./PositionPanel";
import MarketPanel, { type MarketsState } from "./MarketPanel";
import ScenarioPanel, { type ScenarioForm } from "./ScenarioPanel";
import TicketPanel, { type TxState } from "./TicketPanel";
import Footer from "./Footer";

// The wallet button reads browser-only wallet state; render it on the client only.
const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false, loading: () => <div className="h-9 w-[150px] rounded-lg bg-ink-800" /> },
);

type OutcomeSource = "allowlist" | "auto" | "manual" | "default";

const round2 = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : "");

export default function HedgeApp() {
  const { connection } = useConnection();
  const wallet = useWallet();

  // ---- live SOL price (display only) ----
  const [livePrice, setLivePrice] = useState<LivePrice | null | undefined>(undefined);
  useEffect(() => {
    const ctrl = new AbortController();
    const load = () => fetchSolPrice(ctrl.signal).then((p) => !ctrl.signal.aborted && setLivePrice(p));
    load();
    const t = setInterval(load, 60_000);
    return () => {
      ctrl.abort();
      clearInterval(t);
    };
  }, []);

  // ---- position form ----
  const [position, setPosition] = useState<PositionForm>({ side: "long", entry: "150.00", leverage: "5", collateral: "1000" });
  const entryTouched = useRef(false);
  useEffect(() => {
    if (livePrice && !entryTouched.current) {
      entryTouched.current = true;
      setPosition((p) => ({ ...p, entry: round2(livePrice.price) }));
    }
  }, [livePrice]);

  // ---- scenario form ----
  const [scenario, setScenario] = useState<ScenarioForm>({
    badPrice: "135.00",
    basePrice: "150.00",
    badOutcome: "yes",
    coverage: 100,
    slippageBps: 100,
  });
  const baseTouched = useRef(false);
  // user typed a bad price themselves: stop auto-filling until another market is picked
  const [badEdited, setBadEdited] = useState(false);
  // price level referenced by the selected market (allowlist triggerPrice or parsed from its name)
  const [marketLevel, setMarketLevel] = useState<{ price: number; source: string } | null>(null);
  const [badNote, setBadNote] = useState<string | undefined>();
  const [levelWarning, setLevelWarning] = useState<string | undefined>();
  const [outcomeSource, setOutcomeSource] = useState<OutcomeSource>("default");

  // Keep the base price in step with entry until edited.
  useEffect(() => {
    const entry = Number(position.entry);
    if (!(entry > 0) || baseTouched.current) return;
    setScenario((s) => ({ ...s, basePrice: round2(entry) }));
  }, [position.entry]);

  // Bad-scenario prefill: use the market's level only if it is a LOSS for the
  // current position; otherwise fall back to a 10% adverse move and say why.
  // Re-evaluated whenever entry, side or market level changes.
  useEffect(() => {
    if (badEdited) return;
    const p = toPosition(position);
    if (!isValidPosition(p)) return;
    if (marketLevel && isAdversePrice(p, marketLevel.price)) {
      setScenario((s) => ({ ...s, badPrice: round2(marketLevel.price) }));
      setBadNote(marketLevel.source);
      setLevelWarning(undefined);
    } else {
      setScenario((s) => ({ ...s, badPrice: round2(defaultBadPrice(p)) }));
      setBadNote("10% adverse move");
      setLevelWarning(
        marketLevel
          ? `The market's level ${price(marketLevel.price)} is not a loss for a ${p.side} from ${price(p.entryPrice)}, so the bad price defaults to a 10% adverse move. Set where SOL would be if the event happens.`
          : undefined,
      );
    }
  }, [position, marketLevel, badEdited]);

  // ---- markets ----
  const [marketsState, setMarketsState] = useState<MarketsState>({ kind: "loading" });
  const [markets, setMarkets] = useState<HedgeMarket[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const applyMarketPrefill = useCallback(
    (m: HedgeMarket, side: "long" | "short") => {
      const hint = parseNameHint(m.name);
      const trigger = m.triggerPrice ?? hint.price;
      setBadEdited(false);
      setMarketLevel(
        trigger && trigger > 0 ? { price: trigger, source: m.triggerPrice ? "from market config" : "from market name" } : null,
      );
      if (m.direction) {
        setScenario((s) => ({ ...s, badOutcome: hedgeSide(m.direction) }));
        setOutcomeSource("allowlist");
      } else {
        const auto = badOutcomeFromHint(hint, side);
        setScenario((s) => ({ ...s, badOutcome: auto ?? "yes" }));
        setOutcomeSource(auto ? "auto" : "default");
      }
    },
    [],
  );

  const fetchMarkets = useCallback(async () => {
    setMarketsState({ kind: "loading" });
    try {
      const result = await loadMarkets(connection);
      setMarkets(result.markets);
      setMarketsState({ kind: "ready", result });
      const first = result.markets.find((m) => isTradable(m.snapshot)) ?? result.markets[0];
      setSelectedKey((cur) => {
        if (cur && result.markets.some((m) => m.pubkey.toBase58() === cur)) return cur;
        if (first) applyMarketPrefill(first, position.side);
        return first ? first.pubkey.toBase58() : null;
      });
    } catch (e) {
      setMarketsState({ kind: "error", message: readableError(e) });
    }
    // position.side is read only for the initial prefill
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, applyMarketPrefill]);

  useEffect(() => {
    fetchMarkets();
  }, [fetchMarkets]);

  // L_eff decays every second; refresh snapshots periodically so quotes stay honest.
  useEffect(() => {
    const t = setInterval(() => {
      const now = Math.floor(Date.now() / 1000);
      setMarkets((ms) => ms.map((m) => refreshSnapshot(m, now)));
    }, 15_000);
    return () => clearInterval(t);
  }, []);

  const market = useMemo(() => markets.find((m) => m.pubkey.toBase58() === selectedKey) ?? null, [markets, selectedKey]);

  const onSelectMarket = (m: HedgeMarket) => {
    setSelectedKey(m.pubkey.toBase58());
    applyMarketPrefill(m, position.side);
  };

  // flipping long/short flips which outcome is bad for auto-detected markets
  useEffect(() => {
    if (outcomeSource !== "auto" || !market) return;
    const auto = badOutcomeFromHint(parseNameHint(market.name), position.side);
    if (auto) setScenario((s) => ({ ...s, badOutcome: auto }));
  }, [position.side, outcomeSource, market]);

  const onScenarioChange = (next: ScenarioForm) => {
    if (next.badPrice !== scenario.badPrice) {
      setBadEdited(true);
      setBadNote(undefined);
      setLevelWarning(undefined);
    }
    if (next.basePrice !== scenario.basePrice) baseTouched.current = true;
    if (next.badOutcome !== scenario.badOutcome) setOutcomeSource("manual");
    setScenario(next);
  };

  const onPositionChange = (next: PositionForm) => {
    if (next.entry !== position.entry) entryTouched.current = true;
    setPosition(next);
  };

  // ---- math ----
  const pos = toPosition(position);
  const posValid = isValidPosition(pos);
  const badPrice = Number(scenario.badPrice);
  const basePrice = Number(scenario.basePrice);
  const pricesValid = badPrice > 0 && basePrice > 0;
  const side: OutcomeSide = scenario.badOutcome;
  const coverage = scenario.coverage / 100;
  const loss = posValid && pricesValid ? lossIfBad(pos, badPrice) : 0;
  const tokens = posValid && pricesValid ? tokensNeeded(pos, badPrice, coverage) : 0;

  const quote = useMemo(() => {
    if (!market || market.snapshot.lEff <= 0) return null;
    const s = market.snapshot;
    const curve = (net: number) => estimateSwapOutput(s.reserveYes, s.reserveNo, s.lEff, net, side).output;
    return quoteHedge(toMicroCeil(tokens), curve, { slippageBps: scenario.slippageBps });
  }, [market, side, tokens, scenario.slippageBps]);

  const table = useMemo(() => {
    if (!posValid || !pricesValid) return null;
    return scenarioTable({
      position: pos,
      badPrice,
      basePrice,
      payoutTokens: quote ? fromMicro(quote.expectedOutRaw) : tokens,
      premium: quote ? fromMicro(quote.amountInRaw) : 0,
    });
    // pos is derived from position
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [position, badPrice, basePrice, quote, tokens, posValid, pricesValid]);

  // ---- balances ----
  const [balances, setBalances] = useState<WalletBalances | null>(null);
  const [balancesError, setBalancesError] = useState<string | null>(null);
  const refreshBalances = useCallback(async () => {
    if (!wallet.publicKey) {
      setBalances(null);
      return;
    }
    try {
      setBalancesError(null);
      setBalances(await loadBalances(connection, wallet.publicKey, market ?? undefined));
    } catch (e) {
      setBalancesError(`Could not load balances: ${readableError(e)}`);
    }
  }, [connection, wallet.publicKey, market]);
  useEffect(() => {
    refreshBalances();
  }, [refreshBalances]);

  // ---- blockers (why the buy button is disabled) ----
  const premium = quote ? fromMicro(quote.amountInRaw) : 0;
  const blockers: string[] = [];
  if (!wallet.connected) blockers.push("Connect a wallet (devnet).");
  if (!market) blockers.push("Pick a market.");
  else if (!isTradable(market.snapshot)) blockers.push(`Market is not tradable: ${statusLabel(market.snapshot.status)}.`);
  if (!posValid) blockers.push("Enter a valid perp position.");
  if (!pricesValid) blockers.push("Enter the scenario prices.");
  if (posValid && pricesValid && loss <= 0)
    blockers.push(
      `No loss at the bad price: ${price(badPrice)} is ${pos.side === "long" ? "above" : "below"} your ${price(pos.entryPrice)} entry, and a ${pos.side} only loses ${pos.side === "long" ? "below" : "above"} entry.`,
    );
  else if (posValid && pricesValid && tokens <= 0) blockers.push("Coverage is 0%: tokens to buy = 0.");
  if (quote && !quote.feasible) blockers.push("Pool liquidity is too thin for this size. Lower the coverage.");
  if (wallet.connected && balances) {
    if (balances.usdc <= 0) blockers.push("No mUSDC in this wallet. Tap the Get 1,000 test mUSDC button below.");
    else if (premium > balances.usdc) blockers.push(`Not enough mUSDC: premium ${usd(premium)}, balance ${usd(balances.usdc)}.`);
    if (balances.sol < MIN_SOL_FOR_TX) blockers.push(`Need about ${MIN_SOL_FOR_TX} devnet SOL for fees and token-account rent.`);
  }

  // ---- buy ----
  const [tx, setTx] = useState<TxState>({ kind: "idle" });
  const onBuy = async () => {
    if (!wallet.publicKey || !market || blockers.length > 0) return;
    const owner = wallet.publicKey;
    try {
      setTx({ kind: "working", step: "Refreshing quote..." });
      // Re-read the pool right before sending so min_output reflects the latest reserves.
      const fresh = (await getClient(connection).fetchMarket(market.pubkey)) as MarketAccount | null;
      if (!fresh) throw new Error("Market account not found on devnet.");
      const live = refreshSnapshot({ ...market, account: fresh }, Math.floor(Date.now() / 1000));
      if (!isTradable(live.snapshot)) throw new Error(`Market is not tradable: ${statusLabel(live.snapshot.status)}.`);
      const s = live.snapshot;
      const freshQuote = quoteHedge(
        toMicroCeil(tokens),
        (net) => estimateSwapOutput(s.reserveYes, s.reserveNo, s.lEff, net, side).output,
        { slippageBps: scenario.slippageBps },
      );
      if (!freshQuote.feasible || freshQuote.amountInRaw <= 0) throw new Error("Could not size the hedge against the current pool.");

      setTx({ kind: "working", step: "Simulating..." });
      const { tx: vtx, blockhash, lastValidBlockHeight } = await buildHedgeTransaction({
        connection,
        owner,
        market: live,
        direction: swapDirection(side),
        amountInRaw: freshQuote.amountInRaw,
        minOutputRaw: freshQuote.minOutputRaw,
      });
      await simulateHedge(connection, vtx);

      setTx({ kind: "working", step: "Approve in wallet..." });
      // Sign in the wallet, broadcast through OUR devnet connection. (Wallet Standard's
      // sendTransaction infers the cluster from the RPC URL and falls back to mainnet
      // for unrecognised custom endpoints.)
      let signature: string;
      if (wallet.signTransaction) {
        const signed = await wallet.signTransaction(vtx);
        setTx({ kind: "working", step: "Sending..." });
        signature = await connection.sendRawTransaction(signed.serialize(), { maxRetries: 3 });
      } else {
        signature = await wallet.sendTransaction(vtx, connection, { maxRetries: 3 });
      }

      setTx({ kind: "working", step: "Confirming on devnet..." });
      const conf = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
      if (conf.value.err) throw new Error(`Transaction failed: ${JSON.stringify(conf.value.err)}`);

      setTx({ kind: "success", signature, tokens: fromMicro(freshQuote.expectedOutRaw), side });
      setMarkets((ms) => ms.map((m) => (m.pubkey.equals(live.pubkey) ? live : m)));
      refreshBalances();
    } catch (e) {
      setTx({ kind: "error", message: readableError(e) });
    }
  };

  const sideNote =
    outcomeSource === "allowlist" ? "from config" : outcomeSource === "auto" ? "auto, verify" : outcomeSource === "manual" ? "manual" : "not detected";

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-ink-800 bg-ink-950/85 px-4 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
              <path d="M12 2 3 6v6c0 5 3.8 8.7 9 10 5.2-1.3 9-5 9-10V6l-9-4Z" fill="none" stroke="#f6b545" strokeWidth="1.8" />
              <path d="M7 13.5 10.5 10l2.5 2.5L17 8.5" fill="none" stroke="#2ee59d" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="text-[15px] font-bold tracking-tight">
              Event<span className="text-hedge">Hedge</span>
            </span>
          </div>
          <span className="hidden text-[11.5px] text-ink-400 md:inline">One-click event hedge for the perp position you already hold</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-1.5 font-mono text-[11.5px] sm:flex" title="Display only. Not used for settlement.">
            <span className="text-ink-400">SOL</span>
            {livePrice === undefined ? (
              <span className="text-ink-500">...</span>
            ) : livePrice ? (
              <>
                <span className="tabular text-ink-100">{price(livePrice.price)}</span>
                <span className="text-[9.5px] text-ink-500">display only · {livePrice.source}</span>
              </>
            ) : (
              <span className="text-ink-500">price unavailable</span>
            )}
          </div>
          <span className="flex items-center gap-1.5 rounded-md border border-hedge/40 bg-hedge/10 px-2 py-1 text-[10.5px] font-bold uppercase tracking-wider text-hedge">
            <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-hedge" /> Devnet
          </span>
          <WalletMultiButton />
        </div>
      </header>

      <main className="grid-bg mx-auto grid w-full max-w-[1400px] shrink-0 grid-cols-1 gap-3 p-3 lg:h-[calc(100vh-56px)] lg:min-h-[600px] lg:grid-cols-[330px_minmax(0,1fr)_300px] lg:grid-rows-[minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col gap-3">
          <PositionPanel form={position} onChange={onPositionChange} livePrice={livePrice} />
          <MarketPanel state={marketsState} markets={markets} selected={selectedKey} onSelect={onSelectMarket} onRetry={fetchMarkets} />
        </div>
        <div className="flex min-h-0 flex-col">
          <ScenarioPanel
            form={scenario}
            onChange={onScenarioChange}
            table={table}
            lossIfBad={loss}
            tokens={tokens}
            liquidatedAtBad={posValid && badPrice > 0 && isLiquidatedAt(pos, badPrice)}
            badPriceAutoNote={badNote}
            levelWarning={levelWarning}
            sideNote={sideNote}
            payoutBasis={quote ? `expected ${num(fromMicro(quote.expectedOutRaw), 2)}, at least ${num(fromMicro(quote.minOutputRaw), 2)} after slippage` : "no market selected"}
          />
        </div>
        <div className="flex min-h-0 flex-col">
          <TicketPanel
            market={market}
            side={side}
            quote={quote}
            connected={wallet.connected}
            balances={balances}
            balancesError={balancesError}
            blockers={blockers}
            tx={tx}
            onBuy={onBuy}
            onDismiss={() => setTx({ kind: "idle" })}
            walletAddress={wallet.publicKey ? wallet.publicKey.toBase58() : null}
            onFaucetDone={refreshBalances}
          />
        </div>
      </main>
      <Footer />
    </div>
  );
}
