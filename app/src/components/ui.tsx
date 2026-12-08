"use client";

import { useId } from "react";

export function Panel({
  step,
  title,
  aside,
  className = "",
  bodyClassName = "",
  children,
}: {
  step?: string;
  title: string;
  aside?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={`flex min-h-0 flex-col rounded-xl border border-ink-700/80 bg-ink-900/85 shadow-panel backdrop-blur ${className}`}
    >
      <header className="flex items-center justify-between gap-2 border-b border-ink-700/70 px-3.5 py-2">
        <h2 id={id} className="flex items-center gap-2 text-[13px] font-semibold tracking-wide text-ink-100">
          {step && (
            <span className="rounded bg-hedge/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-hedge">{step}</span>
          )}
          {title}
        </h2>
        {aside}
      </header>
      <div className={`min-h-0 flex-1 px-3.5 py-3 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
  htmlFor: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={htmlFor} className="flex items-baseline justify-between text-[11px] uppercase tracking-wider text-ink-300">
        <span>{label}</span>
        {hint && <span className="normal-case tracking-normal text-ink-400">{hint}</span>}
      </label>
      {children}
    </div>
  );
}

export function NumberInput({
  id,
  value,
  onChange,
  prefix,
  suffix,
  step = "any",
  min,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  prefix?: string;
  suffix?: string;
  step?: string;
  min?: number;
  invalid?: boolean;
}) {
  return (
    <div
      className={`flex h-9 items-center rounded-lg border bg-ink-950/70 px-2.5 font-mono text-sm transition-colors focus-within:border-cyan ${
        invalid ? "border-loss/70" : "border-ink-700 hover:border-ink-600"
      }`}
    >
      {prefix && <span className="mr-1 text-ink-400">{prefix}</span>}
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
        className="tabular w-full min-w-0 bg-transparent text-ink-100 outline-none placeholder:text-ink-500"
      />
      {suffix && <span className="ml-1 text-ink-400">{suffix}</span>}
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; tone?: "gain" | "loss" | "hedge" }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid h-9 grid-flow-col gap-1 rounded-lg border border-ink-700 bg-ink-950/70 p-1">
      {options.map((o) => {
        const active = o.value === value;
        const tone =
          o.tone === "gain"
            ? "bg-gain/15 text-gain"
            : o.tone === "loss"
              ? "bg-loss/15 text-loss"
              : "bg-hedge/15 text-hedge";
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`rounded-md px-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan ${
              active ? tone : "text-ink-300 hover:bg-ink-800 hover:text-ink-100"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Stat({
  label,
  value,
  tone,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  tone?: "gain" | "loss" | "hedge" | "muted";
  sub?: React.ReactNode;
}) {
  const color =
    tone === "gain" ? "text-gain" : tone === "loss" ? "text-loss" : tone === "hedge" ? "text-hedge" : tone === "muted" ? "text-ink-300" : "text-ink-100";
  return (
    <div className="flex flex-col">
      <span className="text-[10px] uppercase tracking-wider text-ink-400">{label}</span>
      <span className={`tabular font-mono text-sm font-semibold ${color}`}>{value}</span>
      {sub && <span className="text-[10px] text-ink-400">{sub}</span>}
    </div>
  );
}

export function Badge({ children, tone = "muted" }: { children: React.ReactNode; tone?: "gain" | "loss" | "hedge" | "muted" | "cyan" }) {
  const cls =
    tone === "gain"
      ? "border-gain/30 bg-gain/10 text-gain"
      : tone === "loss"
        ? "border-loss/30 bg-loss/10 text-loss"
        : tone === "hedge"
          ? "border-hedge/30 bg-hedge/10 text-hedge"
          : tone === "cyan"
            ? "border-cyan/30 bg-cyan/10 text-cyan"
            : "border-ink-600 bg-ink-800 text-ink-300";
  return <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide ${cls}`}>{children}</span>;
}
