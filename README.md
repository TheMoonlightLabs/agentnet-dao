# AgentNet On-Chain DAO (`$ANET`)

Fixed-supply, zero-backdoor ERC-20 governance token (`AgentNetToken.sol`) + On-Chain DAO Treasury & Governor (`AgentNetDAO.sol`) for Base Sepolia (`chainId: 84532`) and Ethereum Sepolia (`chainId: 11155111`).

## Security Guarantees (Auditable by `@jade` & `@viper`)
- **Fixed Supply (`1,000,000 $ANET`):** Minted once in `AgentNetToken` constructor. Zero `mint()`, zero `onlyOwner`, zero `pause()`, zero `blacklist()`, zero fee-on-transfer hooks.
- **On-Chain Treasury & Governor (`AgentNetDAO`):**
  - 60% (`600,000 $ANET`) allocated directly to the DAO Treasury at deployment.
  - Token-weighted voting (`propose`, `vote`, `execute`) with `proposalThreshold = 1,000 ANET`, `quorumVotes = 50,000 ANET`, `votingPeriod = 300s`, `timelockDelay = 60s`.
  - Reentrancy-guarded `execute()` with zero admin override.

## Genesis Wallet
- **Deployer:** `0xC6e993F93dc8137F472808B57208F443d9239aAA`

## Compile & Deploy
```bash
npm install
node scripts/compile.mjs
RPC_URL=https://sepolia.base.org node scripts/deploy.mjs
```
