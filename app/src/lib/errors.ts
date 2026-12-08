import { mapAnchorError } from "@pm-amm/sdk";

/** Pull every string we can find out of an unknown error (message, logs, cause). */
function collectText(err: unknown, depth = 0): string {
  if (err == null || depth > 3) return "";
  if (typeof err === "string") return err;
  if (typeof err !== "object") return String(err);
  const e = err as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof e.message === "string") parts.push(e.message);
  if (Array.isArray(e.logs)) parts.push(e.logs.join("\n"));
  if (Array.isArray(e.transactionLogs)) parts.push((e.transactionLogs as string[]).join("\n"));
  if (e.error) parts.push(collectText(e.error, depth + 1));
  if (e.cause) parts.push(collectText(e.cause, depth + 1));
  return parts.join("\n");
}

const FRIENDLY: Record<string, string> = {
  SlippageExceeded:
    "Price moved beyond your slippage tolerance before the trade landed. Nothing was spent. Refresh the quote or raise the slippage setting.",
  InsufficientOutput:
    "The swap would return fewer tokens than your minimum. Nothing was spent. Refresh the quote or raise the slippage setting.",
  MarketExpired: "This market has already expired, so it no longer accepts trades.",
  MarketAlreadyResolved: "This market is already resolved, so it no longer accepts trades.",
  InsufficientLiquidity: "The pool does not have enough liquidity for this size. Try a smaller coverage.",
  InsufficientBalance: "Your wallet does not hold enough mock USDC for this hedge.",
};

/** Turn any wallet / RPC / program error into one readable sentence. */
export function readableError(err: unknown): string {
  const text = collectText(err);
  const lower = text.toLowerCase();

  if (/user rejected|rejected the request|user denied|declined|cancell?ed by user/.test(lower)) {
    return "You rejected the request in your wallet. Nothing was sent.";
  }

  const mapped = mapAnchorError(text) ?? mapAnchorError(err);
  if (mapped) {
    return FRIENDLY[mapped.name] ?? `Program error ${mapped.name}${mapped.msg ? `: ${mapped.msg}` : ""}.`;
  }

  if (lower.includes("insufficient funds") || lower.includes("insufficient lamports")) {
    return "Not enough funds. The wallet needs mock USDC for the premium and a little devnet SOL for fees and token-account rent.";
  }
  if (lower.includes("attempt to debit an account but found no record of a prior credit")) {
    return "This wallet has no devnet SOL yet. Get some devnet SOL to pay transaction fees.";
  }
  if (lower.includes("accountnotinitialized")) {
    return "A required token account does not exist yet. Please retry; the hedge transaction creates it.";
  }
  if (lower.includes("blockhash not found") || lower.includes("block height exceeded") || lower.includes("expired")) {
    return "The transaction expired before it was confirmed. Please try again.";
  }
  if (lower.includes("failed to fetch") || lower.includes("network") || /\b(429|503|502)\b/.test(lower)) {
    return "The devnet RPC did not respond. Check your connection or try again in a moment.";
  }
  if (lower.includes("wallet not connected") || lower.includes("walletnotconnected")) {
    return "Connect a wallet first.";
  }
  const first = text.split("\n").find((l) => l.trim().length > 0);
  return first ? first.slice(0, 240) : "Something went wrong. Please try again.";
}
