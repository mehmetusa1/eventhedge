"use client";

import { useMemo, useState } from "react";
import type { HedgeMarket, MarketLoadResult } from "@/lib/chain";
import { isTradable, statusLabel } from "@/lib/market";
import { pct, shortKey, timeLeft, utcDate } from "@/lib/format";
import { USES_PROJECT_MINT, explorerAddressUrl } from "@/lib/config";
import { Badge, Panel } from "./ui";

export type MarketsState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; result: MarketLoadResult };

export default function MarketPanel({
  state,
  markets,
  selected,
  onSelect,
  onRetry,
}: {
  state: MarketsState;
  markets: HedgeMarket[];
  selected: string | null;
  onSelect: (m: HedgeMarket) => void;
  onRetry: () => void;
}) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return markets;
    return markets.filter((m) => m.label.toLowerCase().includes(s) || m.pubkey.toBase58().toLowerCase().startsWith(s));
  }, [markets, q]);

  const devFallback = state.kind === "ready" && state.result.mode === "dev-fallback";
  const authorMarkets = (state.kind === "ready" && state.result.mode === "allowlist") || USES_PROJECT_MINT;

  return (
    <Panel
      step="02"
      title="Pick the event"
      className="flex-1"
      bodyClassName="flex flex-col gap-2 !py-2.5"
      aside={
        state.kind === "ready" ? (
          <span className="font-mono text-[10px] text-ink-400">
            {markets.length} market{markets.length === 1 ? "" : "s"} · live
          </span>
        ) : null
      }
    >
      {devFallback && (
        <p className="rounded-md border border-hedge/30 bg-hedge/10 px-2 py-1 text-[11px] leading-snug text-hedge">
          Dev fallback: no curated list yet. Showing the 25 soonest-ending open markets for the configured mint. Verify which outcome is bad.
        </p>
      )}
      {state.kind === "ready" && state.result.missing.length > 0 && (
        <p className="rounded-md border border-loss/30 bg-loss/10 px-2 py-1 text-[11px] text-loss">
          {state.result.missing.length} allowlisted market(s) not found on this cluster.
        </p>
      )}

      <label htmlFor="market-search" className="sr-only">
        Search markets
      </label>
      <input
        id="market-search"
        type="search"
        placeholder="Search markets"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="h-8 rounded-lg border border-ink-700 bg-ink-950/70 px-2.5 text-xs text-ink-100 outline-none placeholder:text-ink-500 focus:border-cyan"
      />

      <div className="scroll-thin min-h-[120px] flex-1 overflow-y-auto pr-1" role="listbox" aria-label="Prediction markets">
        {state.kind === "loading" && (
          <div className="space-y-1.5" aria-live="polite">
            <p className="text-[11px] text-ink-400">Fetching markets from Solana devnet...</p>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-ink-800/60" />
            ))}
          </div>
        )}
        {state.kind === "error" && (
          <div role="alert" className="rounded-lg border border-loss/30 bg-loss/10 p-3 text-xs text-loss">
            <p>Could not load markets: {state.message}</p>
            <button type="button" onClick={onRetry} className="mt-2 rounded border border-loss/40 px-2 py-1 font-semibold hover:bg-loss/15">
              Retry
            </button>
          </div>
        )}
        {state.kind === "ready" && filtered.length === 0 && (
          <p className="py-6 text-center text-xs text-ink-400">No open markets match.</p>
        )}
        {state.kind === "ready" &&
          filtered.map((m) => {
            const key = m.pubkey.toBase58();
            const active = key === selected;
            const s = m.snapshot;
            const tradable = isTradable(s);
            return (
              <button
                key={key}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => onSelect(m)}
                className={`mb-1.5 w-full rounded-lg border px-2.5 py-2 text-left transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan ${
                  active
                    ? "border-hedge/60 bg-hedge/[0.07] shadow-[inset_3px_0_0_#f6b545]"
                    : "border-ink-700/70 bg-ink-950/40 hover:border-ink-600 hover:bg-ink-800/50"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="line-clamp-2 text-[12.5px] font-medium leading-snug text-ink-100">{m.label}</span>
                  <span className="tabular shrink-0 font-mono text-sm font-semibold text-cyan" title="Current YES probability from pool reserves">
                    {pct(s.yesPrice, 0)}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-ink-400">
                  <span title={utcDate(m.endTs)}>
                    ends {utcDate(m.endTs).slice(5)} · {timeLeft(s.secondsLeft)}
                  </span>
                  <Badge tone={tradable ? "gain" : "muted"}>{statusLabel(s.status)}</Badge>
                </div>
                <p className="mt-0.5 text-[9.5px] leading-tight text-ink-500">
                  {authorMarkets
                    ? "Demo markets are created by the project author, who resolves them."
                    : `Third-party market; its creator ${shortKey(m.account.authority.toBase58())} resolves it.`}
                </p>
              </button>
            );
          })}
      </div>
      {selected && (
        <a
          href={explorerAddressUrl(selected)}
          target="_blank"
          rel="noreferrer"
          className="truncate text-[10px] text-ink-400 hover:text-cyan"
        >
          Selected market account on Solana Explorer ↗
        </a>
      )}
    </Panel>
  );
}
