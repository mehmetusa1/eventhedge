"use client";

import type { HedgeMarket, WalletBalances } from "@/lib/chain";
import { fromMicro, type HedgeQuote, type OutcomeSide } from "@/lib/hedge";
import { num, pct, usd } from "@/lib/format";
import { explorerTxUrl } from "@/lib/config";
import { useState } from "react";
import { Badge, Panel } from "./ui";

function FaucetButton({ walletAddress, onDone, prominent }: { walletAddress: string; onDone: () => void; prominent: boolean }) {
  const [state, setState] = useState<{ kind: "idle" } | { kind: "working" } | { kind: "ok"; msg: string } | { kind: "err"; msg: string }>({ kind: "idle" });
  async function claim() {
    setState({ kind: "working" });
    try {
      const res = await fetch("/api/faucet", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: walletAddress }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error(data.error || "Faucet request failed.");
      setState({ kind: "ok", msg: `Sent ${data.usdc} mUSDC${data.sol ? ` + ${data.sol} SOL` : ""}.` });
      onDone();
    } catch (e) {
      setState({ kind: "err", msg: e instanceof Error ? e.message : "Faucet request failed." });
    }
  }
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={claim}
        disabled={state.kind === "working"}
        className={`flex w-full items-center justify-center rounded-md border px-2 py-1.5 text-[11.5px] font-semibold disabled:opacity-60 ${
          prominent ? "border-cyan/40 bg-cyan/10 text-cyan hover:bg-cyan/20" : "border-ink-700 text-ink-300 hover:text-ink-100"
        }`}
      >
        {state.kind === "working" ? "Sending test tokens..." : "Get 1,000 test mUSDC"}
      </button>
      {state.kind === "ok" && <p className="mt-1 text-[10.5px] text-gain">{state.msg}</p>}
      {state.kind === "err" && <p className="mt-1 text-[10.5px] text-loss">{state.msg}</p>}
    </div>
  );
}

export type TxState =
  | { kind: "idle" }
  | { kind: "working"; step: string }
  | { kind: "success"; signature: string; tokens: number; side: OutcomeSide }
  | { kind: "error"; message: string };

function Row({ label, value, tone, title }: { label: string; value: React.ReactNode; tone?: string; title?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-[3px]" title={title}>
      <dt className="text-[11.5px] text-ink-300">{label}</dt>
      <dd className={`tabular font-mono text-[12.5px] ${tone ?? "text-ink-100"}`}>{value}</dd>
    </div>
  );
}

export default function TicketPanel({
  market,
  side,
  quote,
  connected,
  balances,
  balancesError,
  blockers,
  tx,
  onBuy,
  onDismiss,
  walletAddress,
  onFaucetDone,
}: {
  walletAddress: string | null;
  onFaucetDone: () => void;
  market: HedgeMarket | null;
  side: OutcomeSide;
  quote: HedgeQuote | null;
  connected: boolean;
  balances: WalletBalances | null;
  balancesError: string | null;
  blockers: string[];
  tx: TxState;
  onBuy: () => void;
  onDismiss: () => void;
}) {
  const sidePrice = market?.snapshot.yesPrice == null ? null : side === "yes" ? market.snapshot.yesPrice : 1 - market.snapshot.yesPrice;
  const impact = quote && quote.avgPrice > 0 && sidePrice && sidePrice > 0 ? quote.avgPrice / sidePrice - 1 : 0;
  const working = tx.kind === "working";
  const disabled = blockers.length > 0 || working;

  return (
    <Panel step="04" title="Hedge ticket" className="flex-1" bodyClassName="scroll-thin flex flex-col gap-2.5 overflow-y-auto">
      <div className="rounded-lg border border-ink-700/70 bg-ink-950/50 px-3 py-2">
        <p className="text-[10px] uppercase tracking-wider text-ink-400">Market</p>
        <p className="line-clamp-2 text-[12.5px] font-medium leading-snug">{market ? market.label : "No market selected"}</p>
        {market && (
          <div className="mt-1 flex items-center gap-1.5">
            <Badge tone="hedge">Buy {side.toUpperCase()}</Badge>
            <span className="text-[10px] text-ink-400">{side.toUpperCase()} now {pct(sidePrice, 1)}</span>
          </div>
        )}
      </div>

      <dl>
        <Row label="Tokens (expected)" value={quote ? `${num(fromMicro(quote.expectedOutRaw), 2)}` : "-"} tone="text-hedge" />
        <Row
          label="Min. received"
          value={quote ? num(fromMicro(quote.minOutputRaw), 2) : "-"}
          title="min_output sent to the program; the swap reverts below this"
        />
        <Row label="Avg. price / token" value={quote && quote.avgPrice > 0 ? `$${quote.avgPrice.toFixed(4)}` : "-"} />
        <Row label="Protocol fee (2%)" value={quote ? usd(fromMicro(quote.feeRaw)) : "-"} tone="text-ink-300" />
        <div className="mt-1 flex items-baseline justify-between border-t border-ink-700 pt-2">
          <dt className="text-[12px] font-semibold">Premium (you pay)</dt>
          <dd className="tabular font-mono text-lg font-semibold text-ink-100">{quote ? usd(fromMicro(quote.amountInRaw)) : "-"}</dd>
        </div>
        {impact > 0.15 && (
          <p className="mt-1 rounded border border-hedge/30 bg-hedge/10 px-2 py-1 text-[10.5px] leading-snug text-hedge">
            High price impact: you pay {pct(impact, 0)} over the current {side.toUpperCase()} price. This pool is thin for this size; lower the coverage or pick a deeper market.
          </p>
        )}
      </dl>

      <div className="rounded-lg border border-ink-700/70 bg-ink-950/50 px-3 py-2">
        <p className="mb-1 text-[10px] uppercase tracking-wider text-ink-400">Wallet (devnet)</p>
        {!connected ? (
          <p className="text-[11.5px] text-ink-300">Connect Phantom or Solflare (set to devnet) to see balances.</p>
        ) : balancesError ? (
          <p className="text-[11.5px] text-loss">{balancesError}</p>
        ) : !balances ? (
          <p className="text-[11.5px] text-ink-400">Loading balances...</p>
        ) : (
          <dl className="grid grid-cols-2 gap-x-3">
            <Row label="SOL" value={num(balances.sol, 4)} />
            <Row label="mUSDC" value={num(balances.usdc, 2)} tone={balances.usdc > 0 ? "text-ink-100" : "text-loss"} />
            {market && (
              <>
                <Row label="YES held" value={num(balances.yes, 2)} tone="text-ink-300" />
                <Row label="NO held" value={num(balances.no, 2)} tone="text-ink-300" />
              </>
            )}
          </dl>
        )}
        {connected && balances && walletAddress && (
          <FaucetButton walletAddress={walletAddress} onDone={onFaucetDone} prominent={balances.usdc <= 0} />
        )}
      </div>

      <div className="mt-auto">
        <button
          type="button"
          onClick={onBuy}
          disabled={disabled}
          aria-describedby="buy-reasons"
          className="group relative h-12 w-full overflow-hidden rounded-xl bg-hedge font-semibold text-ink-950 transition-all duration-200 hover:-translate-y-px hover:bg-[#ffc861] hover:shadow-[0_8px_30px_-8px_rgba(246,181,69,0.6)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan disabled:translate-y-0 disabled:cursor-not-allowed disabled:bg-ink-700 disabled:text-ink-400 disabled:shadow-none"
        >
          {working ? (
            <span className="flex items-center justify-center gap-2">
              <span className="pulse-dot h-2 w-2 rounded-full bg-ink-950" /> {tx.step}
            </span>
          ) : (
            <>Buy hedge{quote && quote.amountInRaw > 0 ? ` · ${usd(fromMicro(quote.amountInRaw))}` : ""}</>
          )}
        </button>
        <div id="buy-reasons" aria-live="polite" className="mt-1.5 min-h-[16px]">
          {!working && blockers.length > 0 && (
            <ul className="space-y-0.5 text-[11px] text-ink-400">
              {blockers.map((b) => (
                <li key={b} className="flex gap-1.5">
                  <span aria-hidden className="text-loss">•</span>
                  {b}
                </li>
              ))}
            </ul>
          )}
          {!working && blockers.length === 0 && (
            <p className="text-[11px] text-ink-400">
              One transaction: create token accounts if missing + pm-AMM swap. Phantom: Settings → Developer Settings → Testnet Mode → Solana Devnet.
            </p>
          )}
        </div>
      </div>

      {tx.kind === "success" && (
        <div role="status" className="rise-in rounded-lg border border-gain/40 bg-gain/10 p-3">
          <p className="text-[12.5px] font-semibold text-gain">Hedge bought on devnet</p>
          <p className="mt-0.5 text-[11px] text-ink-200">
            ~{num(tx.tokens, 2)} {tx.side.toUpperCase()} tokens. Each pays 1 mUSDC if the event resolves {tx.side.toUpperCase()}.
          </p>
          <a
            href={explorerTxUrl(tx.signature)}
            target="_blank"
            rel="noreferrer"
            className="mt-2 flex items-center justify-center rounded-md bg-gain px-2 py-2 text-[12.5px] font-bold text-ink-950 hover:brightness-110"
          >
            View transaction on Solana Explorer ↗
          </a>
          <p className="mt-1 truncate text-center font-mono text-[10px] text-ink-400">{tx.signature}</p>
          <button type="button" onClick={onDismiss} className="mt-1 w-full text-[10px] text-ink-400 hover:text-ink-200">
            dismiss
          </button>
        </div>
      )}
      {tx.kind === "error" && (
        <div role="alert" className="rise-in rounded-lg border border-loss/40 bg-loss/10 p-3">
          <p className="text-[12px] font-semibold text-loss">Hedge not placed</p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-ink-200">{tx.message}</p>
          <button type="button" onClick={onDismiss} className="mt-1 text-[10px] text-ink-400 hover:text-ink-200">
            dismiss
          </button>
        </div>
      )}
    </Panel>
  );
}
