/**
 * Pure helpers that turn a decoded pm-AMM Market account into numbers the
 * hedge math can use. No chain access here.
 *
 * On-chain facts (from the SDK + api-reference):
 *  - reserves and l_zero are I80F48 fixed point, in raw 6-dp micro-units
 *  - L_eff = L_0 * sqrt(end_ts - t), t in seconds
 *  - stored reserves are valid at last_accrual_ts; every mutating ix accrues to
 *    "now" first, which scales reserves linearly with L_eff at a fixed price
 *  - winning_side: 0 = open, 1 = YES, 2 = NO
 */

export interface RawMarketNumbers {
  lZero: number; // L_0, already converted from I80F48
  reserveYes: number; // micro-units, from I80F48
  reserveNo: number;
  endTs: number; // unix seconds
  lastAccrualTs: number;
  resolved: boolean;
  winningSide: number;
}

export interface MarketSnapshot {
  /** Reserves and L_eff scaled to `nowSec` (what the swap will see after accrue). */
  reserveYes: number;
  reserveNo: number;
  lEff: number;
  /** YES probability in [0, 1], or null when the curve has no liquidity. */
  yesPrice: number | null;
  secondsLeft: number;
  status: MarketStatus;
}

export type MarketStatus = "open" | "ending" | "ended" | "resolved-yes" | "resolved-no" | "resolved" | "no-liquidity";

/** Minimum seconds left before we refuse to trade (tx latency safety margin). */
export const MIN_SECONDS_TO_TRADE = 60;

export function lEffAt(lZero: number, endTs: number, tSec: number): number {
  const left = endTs - tSec;
  if (!(lZero > 0) || left <= 0) return 0;
  return lZero * Math.sqrt(left);
}

export function snapshotMarket(
  m: RawMarketNumbers,
  nowSec: number,
  priceFromReserves: (x: number, y: number, l: number) => number,
): MarketSnapshot {
  const secondsLeft = Math.max(0, m.endTs - nowSec);
  const lLast = lEffAt(m.lZero, m.endTs, m.lastAccrualTs);
  const lNow = lEffAt(m.lZero, m.endTs, nowSec);
  const hasLiquidity = lLast > 0 && m.reserveYes + m.reserveNo > 0;

  // Price is invariant under accrual, so compute it from the stored snapshot.
  const yesPrice = hasLiquidity ? priceFromReserves(m.reserveYes, m.reserveNo, lLast) : null;
  const k = hasLiquidity && lLast > 0 ? lNow / lLast : 0;

  let status: MarketStatus;
  if (m.resolved) {
    status = m.winningSide === 1 ? "resolved-yes" : m.winningSide === 2 ? "resolved-no" : "resolved";
  } else if (secondsLeft <= 0) status = "ended";
  else if (!hasLiquidity) status = "no-liquidity";
  else if (secondsLeft < MIN_SECONDS_TO_TRADE) status = "ending";
  else status = "open";

  return {
    reserveYes: m.reserveYes * k,
    reserveNo: m.reserveNo * k,
    lEff: lNow,
    yesPrice,
    secondsLeft,
    status,
  };
}

export function isTradable(s: MarketSnapshot): boolean {
  return s.status === "open" && s.lEff > 0;
}

export function statusLabel(s: MarketStatus): string {
  switch (s) {
    case "open":
      return "Open";
    case "ending":
      return "Closing";
    case "ended":
      return "Ended, awaiting resolution";
    case "resolved-yes":
      return "Resolved YES";
    case "resolved-no":
      return "Resolved NO";
    case "resolved":
      return "Resolved";
    case "no-liquidity":
      return "No liquidity";
  }
}

export interface NameHint {
  /** Price level mentioned in the market name, if any. */
  price?: number;
  /** "above": YES means the asset ends above `price`; "below": YES means below. */
  comparator?: "above" | "below";
}

const BELOW_OPS = /^(<|<=|≤|below|under|dip|drop|fall)/;

/**
 * Best-effort parse of names like "SOL > $59.00 at 11:00 UTC" or
 * "SOL dips to $56.85 by Dec 22". Used only to PREFILL fields in the dev
 * fallback; the UI labels the result as auto-detected.
 */
export function parseNameHint(name: string): NameHint {
  const n = name.toLowerCase();
  const m = n.match(
    /(>=|<=|>|<|≥|≤|above|below|over|under|dips? to|drops? to|falls? to|tops?|reach(?:es)?|hits?)\s*\$?\s*(\d+(?:\.\d+)?)/,
  );
  if (!m) {
    const p = n.match(/\$\s*(\d+(?:\.\d+)?)/);
    return p ? { price: Number(p[1]) } : {};
  }
  const value = Number(m[2]);
  return {
    price: Number.isFinite(value) ? value : undefined,
    comparator: BELOW_OPS.test(m[1]) ? "below" : "above",
  };
}

/**
 * Which outcome is the BAD event for a position, given a name hint.
 * A long loses when the price falls (bad = the "below" outcome); a short
 * loses when it rises (bad = the "above" outcome).
 */
export function badOutcomeFromHint(hint: NameHint, side: "long" | "short"): "yes" | "no" | undefined {
  if (!hint.comparator) return undefined;
  const yesMeansBelow = hint.comparator === "below";
  if (side === "long") return yesMeansBelow ? "yes" : "no";
  return yesMeansBelow ? "no" : "yes";
}

/** Decode the fixed 64-byte, zero-padded name field. */
export function decodeMarketName(bytes: number[] | Uint8Array): string {
  const arr = Array.from(bytes ?? []);
  const end = arr.indexOf(0);
  return new TextDecoder().decode(new Uint8Array(end >= 0 ? arr.slice(0, end) : arr)).trim();
}
