// Demo marketleri: kendi mock USDC mint'imizle pm-AMM devnet üzerinde
const fs = require("fs"), path = require("path");
const { Connection, Keypair, PublicKey } = require("@solana/web3.js");
const anchor = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const MINT = new PublicKey(process.argv[2]);
const now = Math.floor(Date.now() / 1000);
const until = (iso) => Math.floor(new Date(iso).getTime() / 1000) - now;
const DEFS = [
  { name: "SOL below $50 by Dec 31, 2026?", end: "2026-12-31T23:59:00Z", bps: 2000, trigger: 50, direction: "below" },
  { name: "SOL below $45 by Jan 31, 2027?", end: "2027-01-31T23:59:00Z", bps: 2500, trigger: 45, direction: "below" },
  { name: "SOL above $75 by Jan 31, 2027?", end: "2027-01-31T23:59:00Z", bps: 1200, trigger: 75, direction: "above" },
];
(async () => {
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(__dirname, "..", ".keys", "demo-wallet.json"), "utf8"))));
  const conn = new Connection("https://api.devnet.solana.com", "confirmed");
  const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(kp), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, MINT);
  const out = [];
  for (const d of DEFS) {
    const r = await client.send.createMarket({ name: d.name, durationSecs: until(d.end), initialPriceBps: d.bps, depositUsdc: 200 });
    console.log(d.name, "->", String(r.marketPda), String(r.signature));
    out.push({ pubkey: String(r.marketPda), label: d.name, triggerPrice: d.trigger, direction: d.direction, endsAt: d.end, createSig: String(r.signature) });
  }
  fs.writeFileSync(path.join(__dirname, "markets.out.json"), JSON.stringify({ collateralMint: MINT.toBase58(), markets: out }, null, 2));
})().catch(e => { console.error("FAIL:", e.message || e); if (e.logs) console.error(e.logs.slice(-6).join("\n")); process.exit(1); });
