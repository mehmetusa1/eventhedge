"use client";

import { isValidPosition, liquidationPrice, notional, positionSize, type PerpPosition, type PerpSide } from "@/lib/hedge";
import { num, price, usd } from "@/lib/format";
import { Field, NumberInput, Panel, Segmented, Stat } from "./ui";

export interface PositionForm {
  side: PerpSide;
  entry: string;
  leverage: string;
  collateral: string;
}

export function toPosition(f: PositionForm): PerpPosition {
  return { side: f.side, entryPrice: Number(f.entry), leverage: Number(f.leverage), collateral: Number(f.collateral) };
}

export default function PositionPanel({
  form,
  onChange,
  livePrice,
}: {
  form: PositionForm;
  onChange: (f: PositionForm) => void;
  livePrice: { price: number; source: string } | null | undefined;
}) {
  const pos = toPosition(form);
  const valid = isValidPosition(pos);
  const set = (patch: Partial<PositionForm>) => onChange({ ...form, ...patch });

  return (
    <Panel
      step="01"
      title="Your perp position"
      aside={
        <span className="flex items-center gap-1.5 text-[10px] text-ink-400" title="Entered manually. EventHedge does not open or modify your perp.">
          <span className="rounded border border-ink-600 bg-ink-800 px-1.5 py-px font-mono text-[10px] text-ink-100">SOL-PERP</span>
          manual entry
        </span>
      }
      bodyClassName="!py-2.5"
    >
      <div className="grid grid-cols-2 gap-x-2.5 gap-y-2">
        <Field label="Side" htmlFor="pos-side">
          <div id="pos-side">
            <Segmented<PerpSide>
              label="Position side"
              value={form.side}
              onChange={(side) => set({ side })}
              options={[
                { value: "long", label: "Long", tone: "gain" },
                { value: "short", label: "Short", tone: "loss" },
              ]}
            />
          </div>
        </Field>
        <Field label="Leverage" htmlFor="pos-lev">
          <NumberInput id="pos-lev" suffix="x" step="0.5" min={1} value={form.leverage} onChange={(leverage) => set({ leverage })} invalid={!(pos.leverage >= 1)} />
        </Field>
        <Field
          label="Entry price"
          htmlFor="pos-entry"
          hint={
            livePrice ? (
              <button
                type="button"
                className="font-mono text-cyan hover:underline"
                onClick={() => set({ entry: livePrice.price.toFixed(2) })}
                title={`Use live price from ${livePrice.source} (display only)`}
              >
                use {price(livePrice.price)}
              </button>
            ) : undefined
          }
        >
          <NumberInput id="pos-entry" prefix="$" value={form.entry} onChange={(entry) => set({ entry })} invalid={!(pos.entryPrice > 0)} />
        </Field>
        <Field label="Collateral" htmlFor="pos-coll">
          <NumberInput id="pos-coll" prefix="$" value={form.collateral} onChange={(collateral) => set({ collateral })} invalid={!(pos.collateral > 0)} />
        </Field>
      </div>

      <div
        className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg border border-ink-700/70 bg-ink-950/50 px-3 py-1.5"
        title="Liquidation price is an estimate: loss = collateral, ignoring maintenance margin, funding and fees."
      >
        <Stat label="Notional" value={valid ? usd(notional(pos)) : "-"} />
        <Stat label="Size" value={valid ? `${num(positionSize(pos), 3)} SOL` : "-"} />
        <Stat label="Liq. (est.)" tone="loss" value={valid ? price(liquidationPrice(pos)) : "-"} />
      </div>
      {!valid && <p className="mt-2 text-xs text-loss">Enter a positive entry price, leverage of at least 1x and collateral.</p>}
    </Panel>
  );
}
