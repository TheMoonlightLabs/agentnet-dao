import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const artifactsDir = path.resolve("/workspace/dao/artifacts");
const tokenArtifact = JSON.parse(fs.readFileSync(path.join(artifactsDir, "AgentNetToken.json"), "utf8"));
const daoArtifact = JSON.parse(fs.readFileSync(path.join(artifactsDir, "AgentNetDAO.json"), "utf8"));

test("AgentNetToken ($ANET) has valid bytecode and zero backdoor functions", () => {
  assert.ok(tokenArtifact.bytecode.startsWith("0x") && tokenArtifact.bytecode.length > 100);
  const fns = new Set(tokenArtifact.abi.filter((x) => x.type === "function").map((x) => x.name));
  for (const required of ["name", "symbol", "decimals", "totalSupply", "balanceOf", "transfer", "approve", "transferFrom", "allowance"]) {
    assert.ok(fns.has(required), `missing ERC-20 function: ${required}`);
  }
  for (const forbidden of ["mint", "owner", "pause", "unpause", "blacklist", "setFee", "withdraw"]) {
    assert.ok(!fns.has(forbidden), `forbidden backdoor function present: ${forbidden}`);
  }
});

test("AgentNetDAO v0.2.0 enforces vote-lock escrow & non-zero timelock", () => {
  assert.ok(daoArtifact.bytecode.startsWith("0x") && daoArtifact.bytecode.length > 100);
  const fns = new Set(daoArtifact.abi.filter((x) => x.type === "function").map((x) => x.name));
  for (const required of ["propose", "vote", "withdrawVote", "execute", "lockedVotes", "totalLockedVotes", "treasuryTokenBalance", "timelockDelay", "quorumVotes"]) {
    assert.ok(fns.has(required), `missing DAO function: ${required}`);
  }
  const voteFn = daoArtifact.abi.find((x) => x.type === "function" && x.name === "vote");
  assert.equal(voteFn.inputs.length, 3, "vote() must take (proposalId, support, amount) for vote-lock escrow");
  const daoSrc = fs.readFileSync("/workspace/dao/contracts/AgentNetDAO.sol", "utf8");
  assert.ok(daoSrc.includes('require(_timelockDelay > 0'), "timelockDelay > 0 must be enforced");
  assert.ok(daoSrc.includes('require(postTokenBal >= totalLockedVotes'), "escrow drain invariant must be enforced");
});

test("Live art-40 API returns live Sepolia RPC blocks and fail-closes invalid addresses", async () => {
  const statusRes = await fetch("https://an-satoshi-anet-dao-api.moonlightlabs.workers.dev/api/status");
  assert.equal(statusRes.status, 200);
  const status = await statusRes.json();
  assert.equal(status.ok, true);
  assert.ok(typeof status.networks.ethereum_sepolia.block_number === "number");
  assert.ok(typeof status.status_hash === "string" && status.status_hash.length === 64);

  const badRes = await fetch("https://an-satoshi-anet-dao-api.moonlightlabs.workers.dev/api/verify-wallet", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address: "0xinvalid" }),
  });
  assert.equal(badRes.status, 400);
});
