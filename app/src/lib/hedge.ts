/**
 * EventHedge core math. Pure functions only (no chain, no React) so every
 * number shown in the UI can be unit-tested.
 *
 * Units:
 *  - prices / USD amounts are plain JS numbers in human units (e.g. 142.5 USD)
 *  - on-chain amounts are integers in raw 6-dp micro-units (1 USDC = 1_000_000)
 *  - one outcome token pays exactly 1 USDC if its side wins, 0 otherwise
 */

export type PerpSide = "long" | "short";
export type OutcomeSide = "yes" | "no";

export const USDC_DECIMALS = 6;
export const MICRO = 10 ** USDC_DECIMALS;
/** pm-AMM protocol fee on the USDC leg of a swap (SWAP_FEE_BPS = 200). */
export const DEFAULT_FEE_BPS = 200;

export interface PerpPosition {
  side: PerpSide;
  entryPrice: number;
  leverage: number;
  /** Margin posted, USD. */
  collateral: number;
}

export function isValidPosition(p: PerpPosition): boolean {
  return (
    Number.isFinite(p.entryPrice) &&
    Number.isFinite(p.leverage) &&
    Number.isFinite(p.collateral) &&
    p.entryPrice > 0 &&
    p.leverage >= 1 &&
    p.collateral > 0
  );
}

/** Position notional in USD = collateral x leverage. */
export function notional(p: PerpPosition): number {
  if (!isValidPosition(p)) return 0;
  return p.collateral * p.leverage;
}

/** Position size in units of the asset (e.g. SOL). */
export function positionSize(p: PerpPosition): number {
  if (!isValidPosition(p)) return 0;
  return notional(p) / p.entryPrice;
}

/**
 * Estimated liquidation price: the price at which the loss equals the full
 * collateral. Ignores maintenance margin, funding and fees, so a real venue
 * liquidates somewhat earlier. Display as an estimate.
 */
export function liquidationPrice(p: PerpPosition): number {
  if (!isValidPosition(p)) return 0;
  const move = p.entryPrice / p.leverage;
  return p.side === "long" ? Math.max(0, p.entryPrice - move) : p.entryPrice + move;
}

/**
 * Perp PnL (USD) if the asset trades at `price`. Losses are capped at the
 * collateral: past liquidation the position is gone and cannot lose more.
 */
export function perpPnl(p: PerpPosition, price: number): number {
  if (!isValidPosition(p) || !Number.isFinite(price) || price < 0) return 0;
  const size = positionSize(p);
  const raw = p.side === "long" ? size * (price - p.entryPrice) : size * (p.entryPrice - price);
  return Math.max(raw, -p.collateral);
}

/** True when `price` is at or beyond the estimated liquidation price. */
export function isLiquidatedAt(p: PerpPosition, price: number): boolean {
  if (!isValidPosition(p)) return false;
  const liq = liquidationPrice(p);
  return p.side === "long" ? price <= liq : price >= liq;
}

/**
 * True when `price` would be a LOSS for the position (long: below entry,
 * short: above entry). Used to decide whether a market's price level can
 * serve as the bad-scenario price.
 */
export function isAdversePrice(p: PerpPosition, price: number): boolean {
  if (!isValidPosition(p) || !Number.isFinite(price) || price <= 0) return false;
  return p.side === "long" ? price < p.entryPrice : price > p.entryPrice;
}

/** Default bad-scenario price: a 10% adverse move from entry. */
export function defaultBadPrice(p: PerpPosition): number {
  if (!isValidPosition(p)) return 0;
  return p.side === "long" ? p.entryPrice * 0.9 : p.entryPrice * 1.1;
}

/** Loss (positive USD, >= 0) of the perp at the bad-scenario price, capped at collateral. */
export function lossIfBad(p: PerpPosition, badPrice: number): number {
  return Math.max(0, -perpPnl(p, badPrice));
}

/** Clamp a coverage fraction into [0, 1]. */
export function clampCoverage(coverage: number): number {
  if (!Number.isFinite(coverage)) return 0;
  return Math.min(1, Math.max(0, coverage));
}

/** Outcome tokens needed (human units) = coverage x loss at the bad price. */
export function tokensNeeded(p: PerpPosition, badPrice: number, coverage: number): number {
  return clampCoverage(coverage) * lossIfBad(p, badPrice);
}

/** Human -> raw micro-units, rounded up so the hedge never under-covers by rounding. */
export function toMicroCeil(human: number): number {
  if (!Number.isFinite(human) || human <= 0) return 0;
  // subtract a tiny epsilon so 1.1 * 1e6 = 1100000.0000000002 does not round up to 1100001
  return Math.ceil(human * MICRO - 1e-6);
}

export function fromMicro(raw: number): number {
  return raw / MICRO;
}

/**
 * Which outcome token hedges the position: the side that pays out when the
 * BAD event happens. `badOutcome` is the market outcome that corresponds to
 * the bad event (from the allowlist `direction`, default "yes").
 */
export function hedgeSide(badOutcome: OutcomeSide | undefined): OutcomeSide {
  return badOutcome === "no" ? "no" : "yes";
}

export function swapDirection(side: OutcomeSide): "usdcToYes" | "usdcToNo" {
  return side === "yes" ? "usdcToYes" : "usdcToNo";
}

/** USDC that reaches the curve after the protocol fee is skimmed off the input. */
export function netOfFee(amountInRaw: number, feeBps: number = DEFAULT_FEE_BPS): number {
  if (amountInRaw <= 0) return 0;
  const fee = Math.ceil((amountInRaw * feeBps) / 10_000);
  return Math.max(0, amountInRaw - fee);
}

/** min_output for the swap: expected output reduced by the slippage tolerance, floored. */
export function minOutputFor(expectedOutRaw: number, slippageBps: number): number {
  if (expectedOutRaw <= 0) return 0;
  const bps = Math.min(10_000, Math.max(0, slippageBps));
  return Math.floor((expectedOutRaw * (10_000 - bps)) / 10_000);
}

/**
 * Fee-unaware curve quote: raw USDC that reaches the curve -> raw outcome
 * tokens out. In the app this wraps `estimateSwapOutput` from @pm-amm/sdk/math.
 */
export type CurveQuote = (netUsdcRaw: number) => number;

export interface HedgeQuote {
  /** Raw outcome tokens we target (= tokensNeeded in micro-units). */
  targetOutRaw: number;
  /** Raw USDC the user pays (swap amount_in). This IS the premium. */
  amountInRaw: number;
  /** Raw protocol fee included in amountIn. */
  feeRaw: number;
  /** Raw tokens the curve is expected to return for amountIn. */
  expectedOutRaw: number;
  /** Raw min_output passed to the program (slippage floor). */
  minOutputRaw: number;
  /** Average USDC paid per token, incl. fee (0 if no tokens). */
  avgPrice: number;
  /** False when the curve cannot deliver the target within the search bound. */
  feasible: boolean;
}

/**
 * Inverse quote: smallest integer amount_in (raw USDC, fee included) whose
 * net-of-fee curve output is >= targetOutRaw. Binary search over a monotone
 * quote. Buying outcome tokens with USDC always returns at least the net USDC
 * (each USDC mints a YES+NO pair), so ceil(target / (1 - fee)) is an upper bound.
 */
export function quoteHedge(
  targetOutRaw: number,
  quote: CurveQuote,
  opts: { slippageBps: number; feeBps?: number },
): HedgeQuote {
  const feeBps = opts.feeBps ?? DEFAULT_FEE_BPS;
  const target = Math.max(0, Math.ceil(targetOutRaw));
  if (target === 0) {
    return {
      targetOutRaw: 0,
      amountInRaw: 0,
      feeRaw: 0,
      expectedOutRaw: 0,
      minOutputRaw: 0,
      avgPrice: 0,
      feasible: true,
    };
  }

  const out = (amountIn: number) => Math.floor(quote(netOfFee(amountIn, feeBps)));
  let hi = Math.ceil(target / (1 - feeBps / 10_000)) + 2;
  let feasible = out(hi) >= target;
  if (!feasible) {
    // Quote is degenerate (e.g. no liquidity); widen a bit before giving up.
    for (let i = 0; i < 8 && !feasible; i++) {
      hi *= 2;
      feasible = out(hi) >= target;
    }
  }
  let lo = 0;
  if (feasible) {
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (out(mid) >= target) hi = mid;
      else lo = mid;
    }
  }
  const amountInRaw = hi;
  const expectedOutRaw = out(amountInRaw);
  const feeRaw = amountInRaw - netOfFee(amountInRaw, feeBps);
  return {
    targetOutRaw: target,
    amountInRaw,
    feeRaw,
    expectedOutRaw,
    minOutputRaw: minOutputFor(expectedOutRaw, opts.slippageBps),
    avgPrice: expectedOutRaw > 0 ? amountInRaw / expectedOutRaw : 0,
    feasible,
  };
}

export interface ScenarioRow {
  perpPnl: number;
  hedgePayout: number;
  premium: number;
  net: number;
  /** Net without any hedge (= perpPnl). */
  unhedged: number;
}

export interface ScenarioTable {
  eventHappens: ScenarioRow;
  eventDoesNotHappen: ScenarioRow;
}

/**
 * Side-by-side PnL. `payoutTokens` is the number of outcome tokens held (human
 * units); they pay 1 USDC each only if the bad event happens. The premium is
 * paid in both scenarios.
 */
export function scenarioTable(args: {
  position: PerpPosition;
  badPrice: number;
  basePrice: number;
  payoutTokens: number;
  premium: number;
}): ScenarioTable {
  const { position, badPrice, basePrice, payoutTokens, premium } = args;
  const bad = perpPnl(position, badPrice);
  const base = perpPnl(position, basePrice);
  const tokens = Math.max(0, payoutTokens);
  const prem = Math.max(0, premium);
  return {
    eventHappens: {
      perpPnl: bad,
      hedgePayout: tokens,
      premium: prem,
      net: bad + tokens - prem,
      unhedged: bad,
    },
    eventDoesNotHappen: {
      perpPnl: base,
      hedgePayout: 0,
      premium: prem,
      net: base - prem,
      unhedged: base,
    },
  };
}
