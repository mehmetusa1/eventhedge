import {
  ComputeBudgetProgram,
  Connection,
  type GetProgramAccountsFilter,
  LAMPORTS_PER_SOL,
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { CU, PROTOCOL_DAO, PmAmmClient, type MarketAccount } from "@pm-amm/sdk";
import { i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk/math";
import { MARKET_ALLOWLIST, type AllowlistedMarket } from "@/config/markets";
import {
  MARKET_ACCOUNT_SIZE,
  MARKET_OFFSET_COLLATERAL_MINT,
  MARKET_OFFSET_RESOLVED,
  PROGRAM_ID,
  USDC_MINT,
} from "./config";
import { decodeMarketName, snapshotMarket, type MarketSnapshot } from "./market";

let readOnlyClient: PmAmmClient | null = null;
export function getClient(connection: Connection): PmAmmClient {
  if (!readOnlyClient || readOnlyClient.connection !== connection) {
    readOnlyClient = PmAmmClient.readOnly(connection, PROGRAM_ID, USDC_MINT);
  }
  return readOnlyClient;
}

export interface HedgeMarket {
  pubkey: PublicKey;
  account: MarketAccount;
  name: string;
  label: string;
  endTs: number;
  triggerPrice?: number;
  direction?: "yes" | "no";
  allowlisted: boolean;
  snapshot: MarketSnapshot;
}

function toHedgeMarket(
  pubkey: PublicKey,
  account: MarketAccount,
  nowSec: number,
  entry?: AllowlistedMarket,
): HedgeMarket {
  const name = decodeMarketName(account.name as unknown as number[]);
  const endTs = Number(account.endTs.toString());
  return {
    pubkey,
    account,
    name,
    label: entry?.label || name || pubkey.toBase58().slice(0, 8),
    endTs,
    triggerPrice: entry?.triggerPrice,
    direction: entry?.direction,
    allowlisted: Boolean(entry),
    snapshot: snapshotMarket(
      {
        lZero: i80f48ToNumber(account.lZero),
        reserveYes: i80f48ToNumber(account.reserveYes),
        reserveNo: i80f48ToNumber(account.reserveNo),
        endTs,
        lastAccrualTs: Number(account.lastAccrualTs.toString()),
        resolved: account.resolved,
        winningSide: account.winningSide,
      },
      nowSec,
      priceFromReserves,
    ),
  };
}

/** Re-derive the time-dependent snapshot (L_eff decays every second). */
export function refreshSnapshot(m: HedgeMarket, nowSec: number): HedgeMarket {
  const entry = m.allowlisted
    ? { pubkey: m.pubkey.toBase58(), label: m.label, triggerPrice: m.triggerPrice, direction: m.direction }
    : undefined;
  return toHedgeMarket(m.pubkey, m.account, nowSec, entry);
}

export interface MarketLoadResult {
  markets: HedgeMarket[];
  mode: "allowlist" | "dev-fallback";
  /** Total accounts the RPC returned before client-side filtering. */
  fetched: number;
  missing: string[];
}

const DEV_FALLBACK_LIMIT = 25;

interface AnchorMarketClient {
  fetchMultiple(keys: PublicKey[]): Promise<(MarketAccount | null)[]>;
  all(filters: GetProgramAccountsFilter[]): Promise<{ publicKey: PublicKey; account: MarketAccount }[]>;
}

/**
 * Allowlist mode: fetch exactly the configured markets (any status, so a
 * resolved demo market still shows as resolved).
 * Dev fallback (empty allowlist): pm-AMM fetchAllMarkets narrowed by RPC
 * filters to the current layout, our collateral mint and unresolved markets;
 * then keep open + liquid ones, SOL-related first.
 */
export async function loadMarkets(connection: Connection): Promise<MarketLoadResult> {
  const client = getClient(connection);
  const nowSec = Math.floor(Date.now() / 1000);
  // The SDK's AccountFetcher type only declares dataSize filters; the runtime
  // object is Anchor's AccountClient, which also supports memcmp + fetchMultiple.
  const marketAccounts = client.accounts.market as unknown as AnchorMarketClient;

  if (MARKET_ALLOWLIST.length > 0) {
    const keys = MARKET_ALLOWLIST.map((m) => new PublicKey(m.pubkey));
    const accounts = await marketAccounts.fetchMultiple(keys);
    const markets: HedgeMarket[] = [];
    const missing: string[] = [];
    accounts.forEach((acc, i) => {
      if (acc) markets.push(toHedgeMarket(keys[i], acc, nowSec, MARKET_ALLOWLIST[i]));
      else missing.push(MARKET_ALLOWLIST[i].pubkey);
    });
    return { markets, mode: "allowlist", fetched: accounts.length, missing };
  }

  const all = await marketAccounts.all([
    { dataSize: MARKET_ACCOUNT_SIZE },
    { memcmp: { offset: MARKET_OFFSET_COLLATERAL_MINT, bytes: USDC_MINT.toBase58() } },
    { memcmp: { offset: MARKET_OFFSET_RESOLVED, bytes: "1" } }, // base58 of [0] = not resolved
  ]);

  // The RPC filters above already keep only collateralMint === configured mint
  // and resolved === false. Here: endTs in the future, soonest first, capped.
  const markets = all
    .filter(({ account }) => account.collateralMint.equals(USDC_MINT) && !account.resolved)
    .map(({ publicKey, account }) => toHedgeMarket(publicKey, account, nowSec))
    .filter((m) => m.endTs > nowSec)
    .sort((a, b) => a.endTs - b.endTs)
    .slice(0, DEV_FALLBACK_LIMIT);
  return { markets, mode: "dev-fallback", fetched: all.length, missing: [] };
}

export interface WalletBalances {
  sol: number;
  usdc: number;
  yes: number;
  no: number;
}

async function tokenBalance(connection: Connection, ata: PublicKey): Promise<number> {
  const info = await connection.getAccountInfo(ata);
  if (!info) return 0;
  const bal = await connection.getTokenAccountBalance(ata);
  return Number(bal.value.uiAmount ?? 0);
}

export async function loadBalances(
  connection: Connection,
  owner: PublicKey,
  market?: HedgeMarket,
): Promise<WalletBalances> {
  const [lamports, usdc, yes, no] = await Promise.all([
    connection.getBalance(owner),
    tokenBalance(connection, getAssociatedTokenAddressSync(USDC_MINT, owner)),
    market ? tokenBalance(connection, getAssociatedTokenAddressSync(market.account.yesMint, owner)) : 0,
    market ? tokenBalance(connection, getAssociatedTokenAddressSync(market.account.noMint, owner)) : 0,
  ]);
  return { sol: lamports / LAMPORTS_PER_SOL, usdc, yes, no };
}

/**
 * Compose the one-transaction hedge, mirroring what pm-AMM's send.swap does:
 *  1. compute budget (CU.HEAVY = 1.4M, same as send.swap)
 *  2. idempotent ATA creation for the user's YES, NO and USDC accounts
 *     (swap fails with AccountNotInitialized if YES or NO is missing)
 *  3. idempotent ATA creation for the protocol DAO and market creator USDC
 *     accounts that receive the 2% fee
 *  4. the pm-AMM swap instruction (USDC -> YES or NO) with a min_output floor
 */
export async function buildHedgeTransaction(args: {
  connection: Connection;
  owner: PublicKey;
  market: HedgeMarket;
  direction: "usdcToYes" | "usdcToNo";
  amountInRaw: number;
  minOutputRaw: number;
}): Promise<{ tx: VersionedTransaction; blockhash: string; lastValidBlockHeight: number }> {
  const { connection, owner, market, direction, amountInRaw, minOutputRaw } = args;
  const client = getClient(connection);
  const acc = market.account;
  const collateralMint = acc.collateralMint;
  const authority = acc.authority;

  const ixs: TransactionInstruction[] = [ComputeBudgetProgram.setComputeUnitLimit({ units: CU.HEAVY })];

  const ensure = (ownerKey: PublicKey, mint: PublicKey, offCurve = false) =>
    createAssociatedTokenAccountIdempotentInstruction(
      owner,
      getAssociatedTokenAddressSync(mint, ownerKey, offCurve),
      ownerKey,
      mint,
    );

  ixs.push(ensure(owner, acc.yesMint));
  ixs.push(ensure(owner, acc.noMint));
  ixs.push(ensure(owner, collateralMint));
  ixs.push(ensure(PROTOCOL_DAO, collateralMint, true));
  if (!authority.equals(owner)) ixs.push(ensure(authority, collateralMint, true));

  ixs.push(
    await client.ix.swap({
      signer: owner,
      market: market.pubkey,
      direction,
      amountIn: amountInRaw,
      minOutput: minOutputRaw,
      creatorAuthority: authority,
      collateralMint,
    }),
  );

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const message = new TransactionMessage({ payerKey: owner, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message();
  return { tx: new VersionedTransaction(message), blockhash, lastValidBlockHeight };
}

/** Simulate before asking the wallet to sign, so program errors read clearly. */
export async function simulateHedge(connection: Connection, tx: VersionedTransaction): Promise<void> {
  const sim = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" });
  if (sim.value.err) {
    const err = new Error(`Simulation failed: ${JSON.stringify(sim.value.err)}`) as Error & { logs?: string[] };
    err.logs = sim.value.logs ?? [];
    throw err;
  }
}
