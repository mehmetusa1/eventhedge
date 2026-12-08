// pm-AMM devnet duman testi: faucet -> createMarket -> swap
const fs = require("fs");
const path = require("path");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const anchor = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");

const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const RPC = process.env.RPC || "https://api.devnet.solana.com";

(async () => {
  const keyDir = path.join(__dirname, "..", ".keys");
  fs.mkdirSync(keyDir, { recursive: true });
  const keyFile = path.join(keyDir, "demo-wallet.json");
  let kp;
  if (fs.existsSync(keyFile)) {
    kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(keyFile, "utf8"))));
  } else {
    kp = Keypair.generate();
    fs.writeFileSync(keyFile, JSON.stringify(Array.from(kp.secretKey)));
  }
  console.log("wallet:", kp.publicKey.toBase58());

  const conn = new Connection(RPC, "confirmed");
  const prog = await conn.getAccountInfo(PROGRAM_ID);
  console.log("program on devnet:", !!prog, prog && prog.executable ? "(executable)" : "");
  if (!prog) throw new Error("pm-AMM devnet program not found");

  let bal = await conn.getBalance(kp.publicKey);
  console.log("SOL balance:", bal / LAMPORTS_PER_SOL);
  if (bal < 0.3 * LAMPORTS_PER_SOL) {
    try {
      const sig = await conn.requestAirdrop(kp.publicKey, 1 * LAMPORTS_PER_SOL);
      await conn.confirmTransaction(sig, "confirmed");
      bal = await conn.getBalance(kp.publicKey);
      console.log("airdrop ok, SOL:", bal / LAMPORTS_PER_SOL);
    } catch (e) {
      console.log("airdrop failed:", e.message);
    }
  }

  const fr = await fetch("https://pm-amm-devnet.vercel.app/api/faucet", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: kp.publicKey.toBase58() }),
  });
  console.log("faucet:", fr.status, (await fr.text()).slice(0, 200));

  const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(kp), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
  console.log("ix keys:", Object.keys(client.ix).join(","));

  if (process.env.CREATE === "1") {
    const r = await client.send.createMarket({
      name: "SMOKE: SOL > $200 on Dec 31?",
      durationSecs: 12 * 86400,
      initialPriceBps: 5000,
      depositUsdc: 100,
    });
    console.log("market:", r.marketPda.toBase58(), r.signature);
    const sw = await client.send.swap(r.marketPda, "usdcToYes", 5_000_000, 1);
    console.log("swap:", sw);
  }
})().catch((e) => { console.error("FAIL:", e); process.exit(1); });
