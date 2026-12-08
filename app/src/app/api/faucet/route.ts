import { NextResponse } from "next/server";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PROJECT_MOCK_USDC } from "@/lib/config";

/**
 * Devnet-only faucet for EventHedge's project mock-USDC.
 * The mint authority key lives in the FAUCET_SECRET_KEY env var (JSON array of 64 bytes),
 * never in the client bundle. Tokens have no value (devnet).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const USDC_PER_CLAIM = 1_000; // mock USDC, 6 decimals
const SOL_DRIP_LAMPORTS = 20_000_000; // 0.02 devnet SOL, only when the wallet is low
const LOW_SOL_LAMPORTS = 15_000_000;
const WALLET_COOLDOWN_MS = 60 * 60 * 1000;
const IP_LIMIT_PER_HOUR = 6;
const GLOBAL_SOL_DRIPS = 200;

const lastClaim = new Map<string, number>();
const lastSolDrip = new Map<string, number>();
const ipHits = new Map<string, number[]>();
let solDrips = 0;

function loadFaucet(): Keypair | null {
  const raw = process.env.FAUCET_SECRET_KEY;
  if (!raw) return null;
  try {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const faucet = loadFaucet();
  if (!faucet) return NextResponse.json({ ok: false, error: "Faucet is not configured on this deployment." }, { status: 503 });

  let wallet: PublicKey;
  try {
    const body = await req.json();
    wallet = new PublicKey(String(body?.wallet ?? ""));
    if (!PublicKey.isOnCurve(wallet.toBytes())) throw new Error("off-curve");
  } catch {
    return NextResponse.json({ ok: false, error: "Send a valid wallet address." }, { status: 400 });
  }

  const now = Date.now();
  const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  const hits = (ipHits.get(ip) ?? []).filter((t) => now - t < 60 * 60 * 1000);
  if (hits.length >= IP_LIMIT_PER_HOUR) {
    return NextResponse.json({ ok: false, error: "Too many requests from this network. Try again later." }, { status: 429 });
  }
  const key = wallet.toBase58();
  const prev = lastClaim.get(key);
  if (prev && now - prev < WALLET_COOLDOWN_MS) {
    const mins = Math.ceil((WALLET_COOLDOWN_MS - (now - prev)) / 60000);
    return NextResponse.json({ ok: false, error: `This wallet already claimed. Try again in ${mins} min.` }, { status: 429 });
  }
  hits.push(now);
  ipHits.set(ip, hits);

  try {
    const rpc = process.env.RPC_URL || process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";
    const connection = new Connection(rpc, "confirmed");
    const mint = new PublicKey(process.env.NEXT_PUBLIC_USDC_MINT || PROJECT_MOCK_USDC);
    const ata = getAssociatedTokenAddressSync(mint, wallet);

    const tx = new Transaction().add(
      createAssociatedTokenAccountIdempotentInstruction(faucet.publicKey, ata, wallet, mint),
      createMintToInstruction(mint, ata, faucet.publicKey, BigInt(USDC_PER_CLAIM) * 1_000_000n),
    );

    let sol = 0;
    const balance = await connection.getBalance(wallet);
    const lastDrip = lastSolDrip.get(key);
    if (balance < LOW_SOL_LAMPORTS && solDrips < GLOBAL_SOL_DRIPS && (!lastDrip || now - lastDrip > 24 * 60 * 60 * 1000)) {
      tx.add(SystemProgram.transfer({ fromPubkey: faucet.publicKey, toPubkey: wallet, lamports: SOL_DRIP_LAMPORTS }));
      sol = SOL_DRIP_LAMPORTS / 1e9;
    }

    const signature = await sendAndConfirmTransaction(connection, tx, [faucet], { commitment: "confirmed" });
    lastClaim.set(key, now);
    if (sol > 0) {
      lastSolDrip.set(key, now);
      solDrips += 1;
    }
    return NextResponse.json({ ok: true, signature, usdc: USDC_PER_CLAIM, sol });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("faucet error", msg);
    return NextResponse.json({ ok: false, error: "The faucet could not send tokens right now. Try again in a minute." }, { status: 502 });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true, enabled: loadFaucet() !== null, usdcPerClaim: USDC_PER_CLAIM });
}
