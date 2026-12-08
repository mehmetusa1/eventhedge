const fs = require("fs"), path = require("path");
const { Connection, Keypair, PublicKey } = require("@solana/web3.js");
const { getOrCreateAssociatedTokenAccount, mintTo } = require("@solana/spl-token");
const anchor = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "markets.out.json"), "utf8"));
const MINT = new PublicKey(cfg.collateralMint);
const AMOUNT = Number(process.argv[2] || 20000);
(async () => {
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path.join(__dirname, "..", ".keys", "demo-wallet.json"), "utf8"))));
  const conn = new Connection("https://api.devnet.solana.com", "confirmed");
  const ata = await getOrCreateAssociatedTokenAccount(conn, kp, MINT, kp.publicKey);
  await mintTo(conn, kp, MINT, ata.address, kp, BigInt(AMOUNT) * 3n * 1_000_000n + 1_000_000_000n);
  const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(kp), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, MINT);
  for (const m of cfg.markets) {
    const sig = await client.send.depositLiquidity(new PublicKey(m.pubkey), AMOUNT);
    console.log(m.label, "+", AMOUNT, "->", String(sig).slice(0, 20) + "...");
  }
})().catch(e => { console.error("FAIL:", e.message || e); if (e.logs) console.error(e.logs.slice(-6).join("\n")); process.exit(1); });
