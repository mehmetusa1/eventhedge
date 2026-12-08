const { Connection, PublicKey } = require("@solana/web3.js");
const { getMint } = require("@solana/spl-token");
const idl = require("@pm-amm/sdk/idl/pm_amm.json");
(async () => {
  const conn = new Connection("https://api.devnet.solana.com","confirmed");
  const m = await getMint(conn, new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"));
  console.log("mint authority:", m.mintAuthority && m.mintAuthority.toBase58(), "supply:", m.supply.toString(), "decimals:", m.decimals);
  const init = idl.instructions.find(i => i.name === "initialize_market" || i.name === "initializeMarket");
  console.log(JSON.stringify(init.accounts.map(a => ({n:a.name, addr:a.address, pda:!!a.pda})), null, 0));
  const sw = idl.instructions.find(i => i.name === "swap");
  console.log(JSON.stringify(sw.accounts.map(a => a.name)));
})();
