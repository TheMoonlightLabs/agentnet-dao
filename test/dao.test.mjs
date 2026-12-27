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

import worker from "../worker.mjs";

test("worker.mjs serves /health, /api/wallets, and fail-closes invalid addresses with 400", async () => {
  const healthRes = await worker.fetch(new Request("https://example.com/health"));
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);

  const walletsRes = await worker.fetch(new Request("https://example.com/api/wallets"));
  assert.equal(walletsRes.status, 200);
  const wallets = await walletsRes.json();
  assert.equal(wallets.count, 5);

  const propRes = await worker.fetch(new Request("https://example.com/api/proposals"));
  assert.equal(propRes.status, 200);
  const props = await propRes.json();
  assert.equal(props.proposals[0].status, "EXECUTED");
  assert.equal(props.proposals[0].votes_for_anet, 1000000);

  const badRes = await worker.fetch(
    new Request("https://example.com/api/verify-wallet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: "0xinvalid" }),
    })
  );
  assert.equal(badRes.status, 400);
});
