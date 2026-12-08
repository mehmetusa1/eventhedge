/**
 * Allowlist of pm-AMM markets that EventHedge offers as hedges.
 *
 * Fill this in after the demo markets are created on devnet:
 *   pubkey       - the Market PDA (base58)
 *   label        - short display label (falls back to the on-chain name)
 *   triggerPrice - the SOL price the event refers to; prefills the
 *                  "bad scenario price" (optional)
 *   direction    - which market outcome is the BAD event for the trader:
 *                  "yes" (default) or "no". The hedge buys that outcome token.
 *
 * Example:
 *   { pubkey: "AbC...xyz", label: "SOL below $120 by Dec 20", triggerPrice: 120, direction: "yes" },
 *
 * DEV FALLBACK: while this array is EMPTY the app lists open pm-AMM devnet
 * markets whose collateralMint equals NEXT_PUBLIC_USDC_MINT (unresolved,
 * endTs in the future, soonest first, max 25), so the flow can be demoed
 * before curated markets exist. A banner in the UI says so. Point
 * NEXT_PUBLIC_USDC_MINT at a project-only test mint to list only your own
 * demo markets.
 */
export interface AllowlistedMarket {
  pubkey: string;
  label?: string;
  triggerPrice?: number;
  direction?: "yes" | "no";
}

export const MARKET_ALLOWLIST: AllowlistedMarket[] = [
  { pubkey: "FwNPrH619HxWowKdCuBMS6fr9NQvLkFFnCzT5b4XkyEw", label: "SOL below $50 by Dec 31, 2026", triggerPrice: 50, direction: "yes" },
  { pubkey: "FPfA3ZBxcuD1zJ4QXyVjg5KNomGgZLiC7VPfpRHTG6eH", label: "SOL below $45 by Jan 31, 2027", triggerPrice: 45, direction: "yes" },
  { pubkey: "BjFNToqoXqqtgbhHvQ5m92kGqaXW1V9i5N4rWXbbteF9", label: "SOL above $70 by Jan 31, 2027 (hedge for shorts)", triggerPrice: 70, direction: "yes" },
];
