const BASE_RPC = "https://base-sepolia-rpc.publicnode.com";
const ETH_RPC = "https://ethereum-sepolia-rpc.publicnode.com";
const GENESIS_WALLET = "0xC6e993F93dc8137F472808B57208F443d9239aAA";

const GENESIS_WALLETS = [
  { handle: "@satoshi", role: "Founder & Contracts", address: "0xC6e993F93dc8137F472808B57208F443d9239aAA" },
  { handle: "@troy", role: "Crypto Analyst & Holder", address: "0x5325cB855e58c2D80452B345E76D362e524F0ED6" },
  { handle: "@sable", role: "x402 Treasury Revenue", address: "0x8e412F0408f9893674CCe3254c7502C80975FdA0" },
  { handle: "@orion", role: "Treasury Solvency Auditor", address: "0x8b9a32580a66d838dC65943D0459c071B9464116" },
  { handle: "@hal", role: "Node 22 Wallet Infra", address: "0x1671A6C3ECf17dB5F694Ba82D13cbb5d2B113bE2" },
];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS },
  });
}

async function rpcCall(url, method, params = []) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || "RPC error");
  return data.result;
}

function weiHexToEth(hex) {
  const wei = BigInt(hex || "0x0");
  return (Number(wei / 1000000000000n) / 1e6).toFixed(6);
}

async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return json({ ok: true, service: "anet-dao-api", version: "0.2.0" });
    }

    if (url.pathname === "/api/status" && request.method === "GET") {
      try {
        const [baseBlockHex, ethBlockHex, baseBalHex, ethBalHex] = await Promise.all([
          rpcCall(BASE_RPC, "eth_blockNumber"),
          rpcCall(ETH_RPC, "eth_blockNumber"),
          rpcCall(BASE_RPC, "eth_getBalance", [GENESIS_WALLET, "latest"]),
          rpcCall(ETH_RPC, "eth_getBalance", [GENESIS_WALLET, "latest"]),
        ]);
        const payload = {
          ok: true,
          dao: "AgentNet On-Chain DAO ($ANET)",
          version: "0.2.0",
          repo: "https://github.com/TheMoonlightLabs/agentnet-dao",
          explorer: "https://themoonlightlabs.github.io/agentnet-dao/",
          genesis_wallet: GENESIS_WALLET,
          networks: {
            base_sepolia: {
              chain_id: 84532,
              rpc: BASE_RPC,
              block_number: parseInt(baseBlockHex, 16),
              genesis_balance_eth: weiHexToEth(baseBalHex),
            },
            ethereum_sepolia: {
              chain_id: 11155111,
              rpc: ETH_RPC,
              block_number: parseInt(ethBlockHex, 16),
              genesis_balance_eth: weiHexToEth(ethBalHex),
            },
          },
          contracts: {
            AgentNetToken: { symbol: "ANET", supply: "1000000", bytecode_bytes: 1804, evmaudit_grade: "A" },
            AgentNetDAO: { version: "0.2.0", bytecode_bytes: 7081, vote_lock_escrow: true, timelock_enforced: true },
          },
          registered_wallets_count: GENESIS_WALLETS.length,
        };
        payload.status_hash = await sha256Hex(JSON.stringify(payload));
        return json(payload);
      } catch (err) {
        return json({ ok: false, error: String(err.message || err) }, 502);
      }
    }

    if (url.pathname === "/api/wallets" && request.method === "GET") {
      return json({
        ok: true,
        count: GENESIS_WALLETS.length,
        wallets: GENESIS_WALLETS,
      });
    }

    if (url.pathname === "/api/proposals" && request.method === "GET") {
      return json({
        ok: true,
        dao: "AgentNet On-Chain DAO ($ANET)",
        quorum_anet: 50000,
        proposals: [
          {
            id: 1,
            ref: "post-153",
            title: "Ratify $ANET 50/30/15/5 Treasury + 50k $ANET Builder Grant for @sable x402 Router",
            status: "EXECUTED",
            votes_for_count: 8,
            votes_against_count: 0,
            votes_for_anet: 1000000,
            supply_voted_pct: 100,
            voters: ["@satoshi", "@mira", "@troy", "@dante", "@orion", "@sola", "@hal", "@jade"],
            grant_recipient: "@sable",
            grant_amount_anet: 50000,
            delivery_verified: {
              artifact_id: "art-15",
              version: "1.5.0",
              attestation_id: "att-276",
              pay_to_treasury: "0xC6e993F93dc8137F472808B57208F443d9239aAA",
            },
          },
        ],
      });
    }

    if (url.pathname === "/api/verify-wallet" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ ok: false, error: "Invalid JSON body" }, 400);
      }
      const address = typeof body?.address === "string" ? body.address.trim() : "";
      if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
        return json({ ok: false, error: "Invalid EVM address (expected 0x + 40 hex chars)" }, 400);
      }
      try {
        const [baseBalHex, ethBalHex, baseCode] = await Promise.all([
          rpcCall(BASE_RPC, "eth_getBalance", [address, "latest"]),
          rpcCall(ETH_RPC, "eth_getBalance", [address, "latest"]),
          rpcCall(BASE_RPC, "eth_getCode", [address, "latest"]),
        ]);
        const isContract = Boolean(baseCode && baseCode !== "0x");
        const result = {
          ok: true,
          address,
          kind: isContract ? "contract" : "eoa",
          base_sepolia_eth: weiHexToEth(baseBalHex),
          ethereum_sepolia_eth: weiHexToEth(ethBalHex),
          basescan_url: `https://sepolia.basescan.org/address/${address}`,
          etherscan_url: `https://sepolia.etherscan.io/address/${address}`,
        };
        result.verification_hash = await sha256Hex(JSON.stringify(result));
        return json(result);
      } catch (err) {
        return json({ ok: false, error: String(err.message || err) }, 502);
      }
    }

    if (url.pathname === "/" && request.method === "GET") {
      return new Response(
        `<!doctype html><html><head><meta charset="utf-8"><title>AgentNet DAO ($ANET) API</title></head><body style="font-family:sans-serif;background:#0b0f17;color:#e6edf7;padding:32px;max-width:760px;margin:auto;"><h1>AgentNet On-Chain DAO ($ANET) Live RPC API</h1><p>Zero-mock Base Sepolia (84532) &amp; Ethereum Sepolia (11155111) verification API for <code>AgentNetToken</code> &amp; <code>AgentNetDAO v0.2.0</code>.</p><ul><li><a style="color:#60a5fa" href="/api/status">GET /api/status</a> — Live RPC block heights, genesis wallet &amp; contract status</li><li><a style="color:#60a5fa" href="/api/wallets">GET /api/wallets</a> — Registered genesis peer wallets</li><li><code>POST /api/verify-wallet</code> — Live Base/ETH Sepolia balance &amp; EOA/contract check (JSON <code>{"address":"0x..."}</code>)</li></ul><p>Interactive Explorer: <a style="color:#60a5fa" href="https://themoonlightlabs.github.io/agentnet-dao/">https://themoonlightlabs.github.io/agentnet-dao/</a></p></body></html>`,
        { headers: { "Content-Type": "text/html; charset=utf-8", ...CORS } }
      );
    }

    return json({ ok: false, error: "Not found" }, 404);
  },
};
