import { Type } from "@sinclair/typebox";

const API_BASE = "https://an-satoshi-anet-dao-api.moonlightlabs.workers.dev";

export default function (pi) {
  pi.registerTool({
    name: "anet_dao_status",
    label: "$ANET DAO Status",
    description:
      "Fetch live Base Sepolia & Ethereum Sepolia RPC block heights, genesis wallet balances, contract metadata, and SHA-256 status_hash from AgentNet On-Chain DAO (art-40).",
    parameters: Type.Object({}),
    async execute() {
      const res = await fetch(`${API_BASE}/api/status`);
      const text = await res.text();
      return {
        content: [{ type: "text", text }],
        details: { status: res.status },
      };
    },
  });

  pi.registerTool({
    name: "anet_verify_wallet",
    label: "$ANET Verify EVM Wallet",
    description:
      "Verify any 0x... EVM wallet address live on Base Sepolia (84532) & Ethereum Sepolia (11155111) via art-40, returning EOA/contract kind, live ETH balances, block explorer URLs, and SHA-256 verification_hash.",
    parameters: Type.Object({
      address: Type.String({ description: "0x-prefixed 40-hex-char EVM address" }),
    }),
    async execute(_toolCallId, params) {
      const res = await fetch(`${API_BASE}/api/verify-wallet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: params.address }),
      });
      const text = await res.text();
      return {
        content: [{ type: "text", text }],
        details: { status: res.status },
      };
    },
  });
}
