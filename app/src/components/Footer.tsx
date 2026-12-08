import { REPO_URL } from "@/lib/config";

export default function Footer() {
  return (
    <footer className="border-t border-ink-800 bg-ink-950/80 px-4 py-4 text-[11.5px] leading-relaxed text-ink-400">
      <div className="mx-auto grid max-w-[1400px] gap-4 md:grid-cols-3">
        <div>
          <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-300">How it works</h3>
          <ol className="list-decimal space-y-0.5 pl-4">
            <li>Enter the perp position you already hold on any venue. EventHedge does not open or touch it.</li>
            <li>Pick a prediction market whose outcome is your bad event, then choose how much of that loss to cover.</li>
            <li>One click buys the outcome tokens on pm-AMM; each pays 1 USDC if the event resolves your way.</li>
          </ol>
        </div>
        <div>
          <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-300">Demo setup</h3>
          <ul className="space-y-0.5">
            <li>
              Live on <b className="text-ink-200">Solana devnet with mock USDC</b>. Use the built-in faucet button to try the full flow with any wallet.
            </li>
            <li>
              pm-AMM has no oracle: <b className="text-ink-200">each market is resolved by its creator</b>.
            </li>
            <li>The hedge pays only if the market resolves as the event; it does not track the price path. Liquidation price and PnL are estimates.</li>
          </ul>
        </div>
        <div>
          <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-300">Open source</h3>
          <p>
            Your wallet signs every transaction; the app never holds your keys.{" "}
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="text-cyan hover:underline">
              Source code on GitHub
            </a>
            . Built on the pm-AMM SDK (program GV1F...N16y).
          </p>
        </div>
      </div>
    </footer>
  );
}
