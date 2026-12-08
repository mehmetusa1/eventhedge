const fs = require("fs"), path = require("path");
const { Connection, Keypair, PublicKey } = require("@solana/web3.js");
const anchor = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const file = path.join(__dirname, "markets.out.json");
const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
(async () => {
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(__dirname, "..", ".keys", "demo-wallet.json"), "utf8"))));
  const conn = new Connection("https://api.devnet.solana.com", "confirmed");
  const client = PmAmmClient.fromProvider(new anchor.AnchorProvider(conn, new anchor.Wallet(kp), { commitment: "confirmed" }), PROGRAM_ID, new PublicKey(cfg.collateralMint));
  const end = "2027-01-31T23:59:00Z";
  const name = "SOL above $70 by Jan 31, 2027?";
  const r = await client.send.createMarket({ name, durationSecs: Math.floor(new Date(end).getTime() / 1000) - Math.floor(Date.now() / 1000), initialPriceBps: 3000, depositUsdc: 20000 });
  console.log(name, "->", String(r.marketPda));
  cfg.markets[2] = { pubkey: String(r.marketPda), label: name, triggerPrice: 70, direction: "above", endsAt: end, createSig: String(r.signature) };
  fs.writeFileSync(file, JSON.stringify(cfg, null, 2));
})().catch(e => { console.error("FAIL:", e.message || e); process.exit(1); });
