/**
 * Live SOL/USD for DISPLAY ONLY (shown in the header, used to prefill the
 * entry price). Never used for settlement. Tries CoinGecko, then Binance.
 * (Pyth Hermes now answers 401 without an API key, so it is not used.)
 */
export interface LivePrice {
  price: number;
  source: string;
}

async function fetchJson(url: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(url, { signal, cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function fetchSolPrice(signal: AbortSignal): Promise<LivePrice | null> {
  try {
    const j = (await fetchJson("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd", signal)) as {
      solana?: { usd?: number };
    };
    const p = j?.solana?.usd;
    if (typeof p === "number" && p > 0) return { price: p, source: "CoinGecko" };
  } catch {
    /* fall through to the next source */
  }
  try {
    const j = (await fetchJson("https://api.binance.com/api/v3/ticker/price?symbol=SOLUSDT", signal)) as { price?: string };
    const p = Number(j?.price);
    if (Number.isFinite(p) && p > 0) return { price: p, source: "Binance" };
  } catch {
    /* fall through */
  }
  return null;
}
