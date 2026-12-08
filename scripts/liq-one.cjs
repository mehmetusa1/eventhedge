const fs = require("fs"), path = require("path");
const { Connection, Keypair, PublicKey } = require("@solana/web3.js");
const anchor = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "markets.out.json"), "utf8"));
const MINT = new PublicKey(cfg.collateralMint);
const idx = Number(process.argv[2]), amt = Number(process.argv[3]);
(async () => {
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(__dirname, "..", ".keys", "demo-wallet.json"), "utf8"))));
  const conn = new Connection("https://api.devnet.solana.com", "confirmed");
  const client = PmAmmClient.fromProvider(new anchor.AnchorProvider(conn, new anchor.Wallet(kp), { commitment: "confirmed" }), PROGRAM_ID, MINT);
  const m = cfg.markets[idx];
  const acc = await client.fetchMarket(new PublicKey(m.pubkey));
  console.log("reserves", String(acc.reserveYes), String(acc.reserveNo), "lZero", String(acc.lZero), "shares", String(acc.totalLpShares));
  try { console.log("sig", await client.send.depositLiquidity(new PublicKey(m.pubkey), amt)); }
  catch (e) { console.log("ERR", e.message.slice(0, 200)); console.log((e.logs || []).join("\n")); }
})();
