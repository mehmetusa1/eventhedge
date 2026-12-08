"use client";

import type { OutcomeSide, ScenarioTable } from "@/lib/hedge";
import { num, usd } from "@/lib/format";
import { Field, NumberInput, Panel, Segmented } from "./ui";

export interface ScenarioForm {
  badPrice: string;
  basePrice: string;
  badOutcome: OutcomeSide;
  coverage: number; // 0..100
  slippageBps: number;
}

function tone(n: number) {
  if (Math.abs(n) < 0.005) return "text-ink-200";
  return n > 0 ? "text-gain" : "text-loss";
}

function PnlChart({ table }: { table: ScenarioTable }) {
  const groups = [
    { label: "Event happens", unhedged: table.eventHappens.unhedged, hedged: table.eventHappens.net },
    { label: "Does not happen", unhedged: table.eventDoesNotHappen.unhedged, hedged: table.eventDoesNotHappen.net },
  ];
  const maxAbs = Math.max(1, ...groups.flatMap((g) => [Math.abs(g.unhedged), Math.abs(g.hedged)]));
  // Layout: values above positive bars / below negative bars, group labels on
  // the bottom line with their own clearance so nothing collides.
  const W = 520;
  const H = 220;
  const mid = 100;
  const half = 80;
  const barW = 70;
  const scale = (v: number) => (Math.abs(v) / maxAbs) * half;

  return (
    <figure aria-label="Net PnL with and without hedge" className="mt-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[220px] w-full" role="img">
        <title>Net PnL per scenario, without hedge versus with hedge</title>
        <line x1="0" x2={W} y1={mid} y2={mid} stroke="#252f3c" strokeDasharray="3 3" />
        {groups.map((g, gi) => {
          const cx = W * (gi === 0 ? 0.27 : 0.73);
          const bars = [
            { v: g.unhedged, x: cx - barW - 4, color: "#5d6b7e", name: "no hedge" },
            { v: g.hedged, x: cx + 4, color: g.hedged >= 0 ? "#2ee59d" : "#ff5d6c", name: "hedged" },
          ];
          return (
            <g key={g.label}>
              {bars.map((b) => {
                const h = Math.max(1.5, scale(b.v));
                const y = b.v >= 0 ? mid - h : mid;
                const ty = b.v >= 0 ? y - 5 : y + h + 15;
                return (
                  <g key={b.name}>
                    <rect
                      x={b.x}
                      y={y}
                      width={barW}
                      height={h}
                      rx="3"
                      fill={b.color}
                      opacity={b.name === "no hedge" ? 0.55 : 0.9}
                      style={{ transition: "all 0.3s cubic-bezier(0.16, 1, 0.3, 1)" }}
                    />
                    <text x={b.x + barW / 2} y={ty} textAnchor="middle" fontSize="13" fill="#d5dce6" fontFamily="var(--font-mono)">
                      {usd(b.v, true).replace(".00", "")}
                    </text>
                  </g>
                );
              })}
              <text x={cx} y={H - 1} textAnchor="middle" fontSize="13" fill="#a9b6c6">
                {g.label}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="flex justify-center gap-4 text-[10px] text-ink-400">
        <span className="flex items-center gap-1">
          <i className="inline-block h-2 w-2 rounded-sm bg-ink-400/60" /> without hedge
        </span>
        <span className="flex items-center gap-1">
          <i className="inline-block h-2 w-2 rounded-sm bg-gain" /> with hedge (net)
        </span>
      </figcaption>
    </figure>
  );
}

export default function ScenarioPanel({
  form,
  onChange,
  table,
  lossIfBad,
  tokens,
  liquidatedAtBad,
  badPriceAutoNote,
  sideNote,
  payoutBasis,
  levelWarning,
}: {
  levelWarning?: string;
  form: ScenarioForm;
  onChange: (f: ScenarioForm) => void;
  table: ScenarioTable | null;
  lossIfBad: number;
  tokens: number;
  liquidatedAtBad: boolean;
  badPriceAutoNote?: string;
  sideNote?: string;
  payoutBasis: string;
}) {
  const set = (patch: Partial<ScenarioForm>) => onChange({ ...form, ...patch });
  const rows: { label: string; key: "perpPnl" | "hedgePayout" | "premium" | "net"; sign?: -1 }[] = [
    { label: "Perp PnL", key: "perpPnl" },
    { label: "Hedge payout", key: "hedgePayout" },
    { label: "Premium paid", key: "premium", sign: -1 },
    { label: "Net", key: "net" },
  ];

  return (
    <Panel step="03" title="Hedge sizing & PnL" className="flex-1" bodyClassName="scroll-thin overflow-y-auto">
      <div className="grid grid-cols-3 gap-2.5">
        <Field label="Bad scenario price" htmlFor="bad-price" hint={badPriceAutoNote}>
          <NumberInput id="bad-price" prefix="$" value={form.badPrice} onChange={(badPrice) => set({ badPrice })} invalid={!(Number(form.badPrice) > 0)} />
        </Field>
        <Field label="If it does not happen" htmlFor="base-price" hint="SOL at">
          <NumberInput id="base-price" prefix="$" value={form.basePrice} onChange={(basePrice) => set({ basePrice })} invalid={!(Number(form.basePrice) > 0)} />
        </Field>
        <Field label="Bad event =" htmlFor="bad-outcome" hint={sideNote}>
          <div id="bad-outcome">
            <Segmented<OutcomeSide>
              label="Which market outcome is the bad event"
              value={form.badOutcome}
              onChange={(badOutcome) => set({ badOutcome })}
              options={[
                { value: "yes", label: "YES" },
                { value: "no", label: "NO" },
              ]}
            />
          </div>
        </Field>
      </div>

      {levelWarning && (
        <p role="note" className="mt-2 rounded-md border border-hedge/30 bg-hedge/10 px-2 py-1 text-[11px] leading-snug text-hedge">
          {levelWarning}
        </p>
      )}

      <div className="mt-3 rounded-lg border border-ink-700/70 bg-ink-950/50 px-3 py-2.5">
        <div className="flex items-baseline justify-between">
          <label htmlFor="coverage" className="text-[11px] uppercase tracking-wider text-ink-300">
            Coverage of the loss at the bad price
          </label>
          <span className="tabular font-mono text-lg font-semibold text-hedge">{form.coverage}%</span>
        </div>
        <input
          id="coverage"
          type="range"
          min={0}
          max={100}
          step={1}
          value={form.coverage}
          onChange={(e) => set({ coverage: Number(e.target.value) })}
          className="coverage mt-2 w-full"
          style={{ ["--fill" as string]: `${form.coverage}%` }}
          aria-valuetext={`${form.coverage} percent`}
        />
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-ink-300">
          <span>
            Loss if bad: <b className="tabular font-mono text-loss">{usd(lossIfBad)}</b>
            {liquidatedAtBad && <span className="ml-1 text-loss">(liquidated, capped at collateral)</span>}
          </span>
          <span>
            Tokens to buy: <b className="tabular font-mono text-hedge">{num(tokens, 2)} {form.badOutcome.toUpperCase()}</b>
          </span>
          <span className="flex items-center gap-1">
            <label htmlFor="slippage">Slippage</label>
            <select
              id="slippage"
              value={form.slippageBps}
              onChange={(e) => set({ slippageBps: Number(e.target.value) })}
              className="rounded border border-ink-700 bg-ink-950 px-1 py-0.5 font-mono text-[11px] text-ink-100 outline-none focus:border-cyan"
            >
              {[50, 100, 200, 300, 500].map((b) => (
                <option key={b} value={b}>
                  {b / 100}%
                </option>
              ))}
            </select>
          </span>
        </div>
      </div>

      {table ? (
        <>
          <table className="tabular mt-3 w-full border-separate border-spacing-0 font-mono text-[12.5px]">
            <caption className="sr-only">PnL by scenario with the hedge</caption>
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-ink-400">
                <th scope="col" className="pb-1 text-left font-medium" />
                <th scope="col" className="pb-1 text-right font-medium">
                  Event happens <span className="normal-case text-ink-500">(SOL ${form.badPrice})</span>
                </th>
                <th scope="col" className="pb-1 text-right font-medium">
                  Does not happen <span className="normal-case text-ink-500">(SOL ${form.basePrice})</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const a = table.eventHappens[r.key] * (r.sign ?? 1);
                const b = table.eventDoesNotHappen[r.key] * (r.sign ?? 1);
                const isNet = r.key === "net";
                return (
                  <tr key={r.key} className={isNet ? "font-semibold" : ""}>
                    <th scope="row" className={`py-1 text-left font-sans text-xs font-normal text-ink-300 ${isNet ? "border-t border-ink-600 pt-1.5 !font-semibold text-ink-100" : ""}`}>
                      {r.label}
                    </th>
                    <td className={`py-1 text-right ${tone(a)} ${isNet ? "border-t border-ink-600 pt-1.5 text-[14px]" : ""}`}>{usd(a, true)}</td>
                    <td className={`py-1 text-right ${tone(b)} ${isNet ? "border-t border-ink-600 pt-1.5 text-[14px]" : ""}`}>{usd(b, true)}</td>
                  </tr>
                );
              })}
              <tr className="text-ink-400">
                <th scope="row" className="pt-1 text-left font-sans text-[11px] font-normal">
                  Without hedge
                </th>
                <td className={`pt-1 text-right text-[11.5px] ${tone(table.eventHappens.unhedged)} opacity-70`}>{usd(table.eventHappens.unhedged, true)}</td>
                <td className={`pt-1 text-right text-[11.5px] ${tone(table.eventDoesNotHappen.unhedged)} opacity-70`}>{usd(table.eventDoesNotHappen.unhedged, true)}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-1 text-[10px] leading-snug text-ink-500">
            Payout = 1 USDC per {form.badOutcome.toUpperCase()} token ({payoutBasis}). Premium includes the 2% pm-AMM fee. Perp PnL ignores funding and fees.
          </p>
          <PnlChart table={table} />
        </>
      ) : (
        <p className="mt-6 text-center text-xs text-ink-400">Enter a valid position and pick a market to see the PnL table.</p>
      )}
    </Panel>
  );
}
