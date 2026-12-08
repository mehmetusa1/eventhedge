import { PublicKey } from "@solana/web3.js";

export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";

export const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");

/** pm-AMM's official devnet mock USDC, shared by every pm-AMM devnet market. */
export const OFFICIAL_MOCK_USDC = "3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ";

/** EventHedge's own devnet mock USDC (demo markets are denominated in it). */
export const PROJECT_MOCK_USDC = "D7UnqtxQHARgVUHCq6LysVYNBYRDad1E33vu6K3utYHK";

export const USDC_MINT = new PublicKey(process.env.NEXT_PUBLIC_USDC_MINT || PROJECT_MOCK_USDC);

/**
 * True when the configured mint is a project-specific test mint, so every
 * market listed was created (and will be resolved) by the project author.
 * With the shared official mock USDC, fallback markets come from third parties.
 */
export const USES_PROJECT_MINT = USDC_MINT.toBase58() !== OFFICIAL_MOCK_USDC;

/** pm-AMM devnet app, which hosts the mock-USDC faucet. Linked, never called. */
export const FAUCET_URL = "https://pm-amm-devnet.vercel.app";

/** Placeholder until the repository is public. */
export const REPO_URL = "https://github.com/mehmetusa1/eventhedge";

export const explorerTxUrl = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddressUrl = (addr: string) =>
  `https://explorer.solana.com/address/${addr}?cluster=devnet`;

/** Current Market account size; older layouts are skipped. */
export const MARKET_ACCOUNT_SIZE = 443;
/** Byte offsets inside the Market account (8-byte discriminator included). */
export const MARKET_OFFSET_COLLATERAL_MINT = 48;
export const MARKET_OFFSET_RESOLVED = 312;

/** Rough SOL needed to pay fees + rent for up to 3 new token accounts. */
export const MIN_SOL_FOR_TX = 0.01;
