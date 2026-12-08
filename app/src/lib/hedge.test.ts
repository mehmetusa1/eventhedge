import { describe, expect, it } from "vitest";
import { estimateSwapOutput, priceFromReserves } from "@pm-amm/sdk/math";
import {
  clampCoverage,
  defaultBadPrice,
  isAdversePrice,
  hedgeSide,
  isLiquidatedAt,
  liquidationPrice,
  lossIfBad,
  minOutputFor,
  netOfFee,
  notional,
  perpPnl,
  positionSize,
  quoteHedge,
  scenarioTable,
  swapDirection,
  toMicroCeil,
  tokensNeeded,
  type PerpPosition,
} from "./hedge";
import {
  badOutcomeFromHint,
  decodeMarketName,
  isTradable,
  lEffAt,
  parseNameHint,
  snapshotMarket,
} from "./market";

describe("market name hints (dev fallback prefill)", () => {
  it("parses comparators and prices", () => {
    expect(parseNameHint("SOL > $59.00 at 11:00 UTC")).toEqual({ price: 59, comparator: "above" });
    expect(parseNameHint("[LC] SOL dips to $56.85 by Dec 22 00:00 UTC")).toEqual({ price: 56.85, comparator: "below" });
    expect(parseNameHint("SOL below $120 by Dec 20")).toEqual({ price: 120, comparator: "below" });
    expect(parseNameHint("SOL<50 tonight")).toEqual({ price: 50, comparator: "below" });
    expect(parseNameHint("Will a Solana client headline drop this week?")).toEqual({});
  });

  it("maps the bad outcome for long and short", () => {
    const above = { price: 59, comparator: "above" as const };
    const below = { price: 50, comparator: "below" as const };
    expect(badOutcomeFromHint(above, "long")).toBe("no");
    expect(badOutcomeFromHint(above, "short")).toBe("yes");
    expect(badOutcomeFromHint(below, "long")).toBe("yes");
    expect(badOutcomeFromHint(below, "short")).toBe("no");
    expect(badOutcomeFromHint({}, "long")).toBeUndefined();
  });
});

const long5x: PerpPosition = { side: "long", entryPrice: 100, leverage: 5, collateral: 1000 };
const short3x: PerpPosition = { side: "short", entryPrice: 100, leverage: 3, collateral: 300 };

describe("perp position basics", () => {
  it("computes notional and size", () => {
    expect(notional(long5x)).toBe(5000);
    expect(positionSize(long5x)).toBe(50);
    expect(notional(short3x)).toBe(900);
    expect(positionSize(short3x)).toBe(9);
  });

  it("estimates liquidation price for long and short", () => {
    expect(liquidationPrice(long5x)).toBeCloseTo(80, 10);
    expect(liquidationPrice(short3x)).toBeCloseTo(133.3333333, 6);
    // 1x long only liquidates at zero
    expect(liquidationPrice({ ...long5x, leverage: 1 })).toBe(0);
  });

  it("returns zeros for invalid input", () => {
    const bad = { ...long5x, collateral: 0 };
    expect(notional(bad)).toBe(0);
    expect(perpPnl(bad, 50)).toBe(0);
    expect(liquidationPrice({ ...long5x, leverage: 0.5 })).toBe(0);
  });
});

describe("perpPnl", () => {
  it("long: gains when price rises, loses when it falls", () => {
    expect(perpPnl(long5x, 110)).toBeCloseTo(500, 10);
    expect(perpPnl(long5x, 90)).toBeCloseTo(-500, 10);
    expect(perpPnl(long5x, 100)).toBe(0);
  });

  it("short: gains when price falls, loses when it rises", () => {
    expect(perpPnl(short3x, 90)).toBeCloseTo(90, 10);
    expect(perpPnl(short3x, 110)).toBeCloseTo(-90, 10);
  });

  it("leverage scales PnL linearly", () => {
    const l10 = { ...long5x, leverage: 10 };
    expect(perpPnl(l10, 95)).toBeCloseTo(2 * perpPnl(long5x, 95), 10);
  });

  it("caps the loss at collateral (liquidation)", () => {
    expect(perpPnl(long5x, 70)).toBe(-1000); // raw would be -1500
    expect(perpPnl(long5x, 80)).toBeCloseTo(-1000, 10); // exactly at liq
    expect(perpPnl(short3x, 200)).toBe(-300); // raw would be -900
    expect(isLiquidatedAt(long5x, 79)).toBe(true);
    expect(isLiquidatedAt(long5x, 81)).toBe(false);
    expect(isLiquidatedAt(short3x, 140)).toBe(true);
  });
});

describe("hedge sizing", () => {
  it("loss at bad price is positive and capped", () => {
    expect(lossIfBad(long5x, 90)).toBeCloseTo(500, 10);
    expect(lossIfBad(long5x, 50)).toBe(1000);
    expect(lossIfBad(long5x, 120)).toBe(0); // "bad" price is actually a gain
    expect(lossIfBad(short3x, 110)).toBeCloseTo(90, 10);
  });

  it("only treats loss-side prices as adverse (prefill guard)", () => {
    expect(isAdversePrice(long5x, 90)).toBe(true);
    expect(isAdversePrice(long5x, 120)).toBe(false); // "SOL below $120" level with entry 100: a long gains
    expect(isAdversePrice(long5x, 100)).toBe(false);
    expect(isAdversePrice(short3x, 120)).toBe(true);
    expect(isAdversePrice(short3x, 80)).toBe(false);
    expect(isAdversePrice(long5x, 0)).toBe(false);
    expect(defaultBadPrice(long5x)).toBeCloseTo(90, 10);
    expect(defaultBadPrice(short3x)).toBeCloseTo(110, 10);
  });

  it("coverage 0% needs no tokens, 100% covers the full loss", () => {
    expect(tokensNeeded(long5x, 90, 0)).toBe(0);
    expect(tokensNeeded(long5x, 90, 1)).toBeCloseTo(500, 10);
    expect(tokensNeeded(long5x, 90, 0.5)).toBeCloseTo(250, 10);
    expect(tokensNeeded(long5x, 50, 1)).toBe(1000); // capped at collateral
  });

  it("clamps coverage", () => {
    expect(clampCoverage(-1)).toBe(0);
    expect(clampCoverage(2)).toBe(1);
    expect(clampCoverage(Number.NaN)).toBe(0);
  });

  it("picks the outcome side from the bad-event direction", () => {
    expect(hedgeSide(undefined)).toBe("yes");
    expect(hedgeSide("yes")).toBe("yes");
    expect(hedgeSide("no")).toBe("no");
    expect(swapDirection("yes")).toBe("usdcToYes");
    expect(swapDirection("no")).toBe("usdcToNo");
  });

  it("converts to micro-units rounding up without float noise", () => {
    expect(toMicroCeil(1.1)).toBe(1_100_000);
    expect(toMicroCeil(0.0000001)).toBe(1);
    expect(toMicroCeil(0)).toBe(0);
    expect(toMicroCeil(-5)).toBe(0);
  });
});

describe("fee and slippage", () => {
  it("skims a 2% fee off the input", () => {
    expect(netOfFee(100_000_000)).toBe(98_000_000);
    expect(netOfFee(1)).toBe(0); // fee rounds up
    expect(netOfFee(0)).toBe(0);
    expect(netOfFee(100_000_000, 0)).toBe(100_000_000);
  });

  it("min output applies slippage and floors", () => {
    expect(minOutputFor(100_000_000, 100)).toBe(99_000_000);
    expect(minOutputFor(1_234_567, 50)).toBe(1_228_394);
    expect(minOutputFor(0, 100)).toBe(0);
    expect(minOutputFor(100, 0)).toBe(100);
  });

  it("inverse quote on a linear curve is exact and minimal", () => {
    // every net USDC buys 2 tokens (price 0.50)
    const linear = (net: number) => net * 2;
    const q = quoteHedge(100_000_000, linear, { slippageBps: 100 });
    expect(q.feasible).toBe(true);
    expect(q.expectedOutRaw).toBeGreaterThanOrEqual(100_000_000);
    // minimal: one micro-unit less would under-deliver
    expect(Math.floor(linear(netOfFee(q.amountInRaw - 1)))).toBeLessThan(100_000_000);
    // premium ~= 50 / 0.98 USDC
    expect(q.amountInRaw / 1e6).toBeCloseTo(50 / 0.98, 4);
    expect(q.feeRaw).toBe(q.amountInRaw - netOfFee(q.amountInRaw));
    expect(q.minOutputRaw).toBe(Math.floor(q.expectedOutRaw * 0.99));
    expect(q.avgPrice).toBeCloseTo(0.5 / 0.98, 4);
  });

  it("zero target gives a zero quote", () => {
    const q = quoteHedge(0, (n) => n * 2, { slippageBps: 100 });
    expect(q).toMatchObject({ amountInRaw: 0, expectedOutRaw: 0, minOutputRaw: 0, feeRaw: 0, feasible: true });
  });

  it("flags an infeasible quote (no liquidity)", () => {
    const q = quoteHedge(1_000_000, () => 0, { slippageBps: 100 });
    expect(q.feasible).toBe(false);
  });

  it("inverse quote against the real pm-AMM curve", () => {
    // 50/50 pool: L_eff = 100k USDC, reserves = L * phi(0)
    const lEff = 100_000 * 1e6;
    const r = lEff * 0.3989422804014327;
    expect(priceFromReserves(r, r, lEff)).toBeCloseTo(0.5, 6);
    const curve = (net: number) => estimateSwapOutput(r, r, lEff, net, "yes").output;
    const target = 500 * 1e6; // 500 YES tokens
    const q = quoteHedge(target, curve, { slippageBps: 100 });
    expect(q.feasible).toBe(true);
    expect(q.expectedOutRaw).toBeGreaterThanOrEqual(target);
    expect(Math.floor(curve(netOfFee(q.amountInRaw - 1)))).toBeLessThan(target);
    // price 0.50 plus a small impact plus 2% fee: between 0.51 and 0.53 per token
    expect(q.avgPrice).toBeGreaterThan(0.51);
    expect(q.avgPrice).toBeLessThan(0.53);
    // buying NO on the same pool is symmetric
    const curveNo = (net: number) => estimateSwapOutput(r, r, lEff, net, "no").output;
    const qNo = quoteHedge(target, curveNo, { slippageBps: 100 });
    expect(Math.abs(qNo.amountInRaw - q.amountInRaw)).toBeLessThan(1000);
  });
});

describe("scenario table", () => {
  it("long 5x, full coverage: hedge offsets the loss minus premium", () => {
    const t = scenarioTable({ position: long5x, badPrice: 90, basePrice: 100, payoutTokens: 500, premium: 260 });
    expect(t.eventHappens.perpPnl).toBeCloseTo(-500, 10);
    expect(t.eventHappens.hedgePayout).toBe(500);
    expect(t.eventHappens.net).toBeCloseTo(-260, 10);
    expect(t.eventHappens.unhedged).toBeCloseTo(-500, 10);
    expect(t.eventDoesNotHappen.perpPnl).toBe(0);
    expect(t.eventDoesNotHappen.hedgePayout).toBe(0);
    expect(t.eventDoesNotHappen.net).toBe(-260);
    expect(t.eventDoesNotHappen.unhedged).toBe(0);
  });

  it("no hedge (coverage 0) equals the unhedged position", () => {
    const t = scenarioTable({ position: short3x, badPrice: 110, basePrice: 95, payoutTokens: 0, premium: 0 });
    expect(t.eventHappens.net).toBeCloseTo(t.eventHappens.unhedged, 10);
    expect(t.eventDoesNotHappen.net).toBeCloseTo(45, 10);
  });

  it("liquidation-capped loss is fully covered at 100%", () => {
    const loss = lossIfBad(long5x, 40);
    const t = scenarioTable({ position: long5x, badPrice: 40, basePrice: 100, payoutTokens: loss, premium: 100 });
    expect(t.eventHappens.perpPnl).toBe(-1000);
    expect(t.eventHappens.net).toBe(-100);
  });
});

describe("market snapshot", () => {
  const raw = { lZero: 100, endTs: 10_000, lastAccrualTs: 0, resolved: false, winningSide: 0, reserveYes: 5000, reserveNo: 5000 };
  const pfr = priceFromReserves;

  it("L_eff decays with sqrt(time left)", () => {
    expect(lEffAt(100, 10_000, 0)).toBe(10_000);
    expect(lEffAt(100, 10_000, 7_500)).toBe(5_000);
    expect(lEffAt(100, 10_000, 10_000)).toBe(0);
  });

  it("scales reserves to now and keeps the price", () => {
    const s = snapshotMarket(raw, 7_500, pfr);
    expect(s.lEff).toBe(5_000);
    expect(s.reserveYes).toBe(2_500);
    expect(s.reserveNo).toBe(2_500);
    expect(s.yesPrice).toBeCloseTo(0.5, 6);
    expect(s.status).toBe("open");
    expect(isTradable(s)).toBe(true);
    const skew = snapshotMarket({ ...raw, reserveYes: 8000, reserveNo: 2000 }, 7_500, pfr);
    const skewStored = pfr(8000, 2000, 10_000);
    expect(skew.yesPrice).toBeCloseTo(skewStored, 10);
    expect(pfr(skew.reserveYes, skew.reserveNo, skew.lEff)).toBeCloseTo(skewStored, 10);
  });

  it("reports status", () => {
    expect(snapshotMarket(raw, 10_001, pfr).status).toBe("ended");
    expect(snapshotMarket(raw, 9_990, pfr).status).toBe("ending");
    expect(snapshotMarket({ ...raw, resolved: true, winningSide: 1 }, 5, pfr).status).toBe("resolved-yes");
    expect(snapshotMarket({ ...raw, resolved: true, winningSide: 2 }, 5, pfr).status).toBe("resolved-no");
    const empty = snapshotMarket({ ...raw, reserveYes: 0, reserveNo: 0 }, 5, pfr);
    expect(empty.status).toBe("no-liquidity");
    expect(empty.yesPrice).toBeNull();
    expect(isTradable(empty)).toBe(false);
  });

  it("decodes zero-padded names", () => {
    const bytes = Array.from(new TextEncoder().encode("SOL < $50?")).concat(new Array(54).fill(0));
    expect(decodeMarketName(bytes)).toBe("SOL < $50?");
  });
});
