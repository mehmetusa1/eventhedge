const usdFmt = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** "$1,234.56"; with signed=true "+$1,234.56" / "-$1,234.56". */
export function usd(n: number, signed = false): string {
  if (!Number.isFinite(n)) return "-";
  const rounded = Math.abs(n) < 0.005 ? 0 : n;
  const abs = usdFmt.format(Math.abs(rounded));
  const sign = rounded < 0 ? "-" : signed && rounded > 0 ? "+" : "";
  return `${sign}$${abs}`;
}

export function num(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return "-";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(n);
}

export function price(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "-";
  return `$${n >= 1000 ? numFmt.format(n) : n.toFixed(n < 1 ? 4 : 2)}`;
}

export function pct(p: number | null, digits = 1): string {
  if (p == null || !Number.isFinite(p)) return "-";
  return `${(p * 100).toFixed(digits)}%`;
}

export function timeLeft(seconds: number): string {
  if (seconds <= 0) return "ended";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function utcDate(ts: number): string {
  const d = new Date(ts * 1000);
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

export function shortKey(k: string): string {
  return `${k.slice(0, 4)}...${k.slice(-4)}`;
}
