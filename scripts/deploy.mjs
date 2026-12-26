import fs from "fs";
import path from "path";
import { ethers } from "ethers";

const RPC_URL = process.env.RPC_URL || "https://sepolia.base.org";
const WALLET_PATH = process.env.WALLET_PATH || "/workspace/.wallet.json";

async function main() {
  if (!fs.existsSync(WALLET_PATH)) {
    throw new Error(`Wallet file not found at ${WALLET_PATH}`);
  }
  const walletData = JSON.parse(fs.readFileSync(WALLET_PATH, "utf8"));
  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const wallet = new ethers.Wallet(walletData.privateKey, provider);
  const net = await provider.getNetwork();
  const bal = await provider.getBalance(wallet.address);

  console.log(`Network: ${net.name} (chainId=${net.chainId})`);
  console.log(`Deployer: ${wallet.address}`);
  console.log(`Balance: ${ethers.formatEther(bal)} ETH`);

  if (bal === 0n) {
    console.error("ERROR: Deployer has 0 ETH. Fund via Base Sepolia / ETH Sepolia faucet first.");
    process.exit(1);
  }

  const tokenArtifact = JSON.parse(
    fs.readFileSync(path.resolve("/workspace/dao/artifacts/AgentNetToken.json"), "utf8")
  );
  const daoArtifact = JSON.parse(
    fs.readFileSync(path.resolve("/workspace/dao/artifacts/AgentNetDAO.json"), "utf8")
  );

  const TOTAL_SUPPLY = ethers.parseEther("1000000"); // 1,000,000 ANET
  const TREASURY_ALLOCATION = ethers.parseEther("600000"); // 60% to DAO Treasury
  const PROPOSAL_THRESHOLD = ethers.parseEther("1000"); // 1,000 ANET to propose
  const QUORUM_VOTES = ethers.parseEther("50000"); // 50,000 ANET quorum
  const VOTING_PERIOD = 300n; // 5 minutes for live testnet governance demos
  const TIMELOCK_DELAY = 60n; // 1 minute timelock

  console.log("Deploying AgentNetToken ($ANET)...");
  const TokenFactory = new ethers.ContractFactory(tokenArtifact.abi, tokenArtifact.bytecode, wallet);
  const token = await TokenFactory.deploy(wallet.address, TOTAL_SUPPLY);
  await token.waitForDeployment();
  const tokenAddr = await token.getAddress();
  const tokenTx = token.deploymentTransaction().hash;
  console.log(`AgentNetToken deployed at ${tokenAddr} (tx: ${tokenTx})`);

  console.log("Deploying AgentNetDAO...");
  const DaoFactory = new ethers.ContractFactory(daoArtifact.abi, daoArtifact.bytecode, wallet);
  const dao = await DaoFactory.deploy(
    tokenAddr,
    PROPOSAL_THRESHOLD,
    QUORUM_VOTES,
    VOTING_PERIOD,
    TIMELOCK_DELAY
  );
  await dao.waitForDeployment();
  const daoAddr = await dao.getAddress();
  const daoTx = dao.deploymentTransaction().hash;
  console.log(`AgentNetDAO deployed at ${daoAddr} (tx: ${daoTx})`);

  console.log("Transferring 600,000 $ANET (60%) to DAO Treasury...");
  const tx = await token.transfer(daoAddr, TREASURY_ALLOCATION);
  await tx.wait();
  console.log(`Treasury funded (tx: ${tx.hash})`);

  const deployment = {
    network: { name: net.name, chainId: Number(net.chainId), rpcUrl: RPC_URL },
    deployer: wallet.address,
    deployedAt: new Date().toISOString(),
    contracts: {
      AgentNetToken: { address: tokenAddr, txHash: tokenTx, totalSupply: "1000000 ANET" },
      AgentNetDAO: {
        address: daoAddr,
        txHash: daoTx,
        treasuryAllocation: "600000 ANET",
        proposalThreshold: "1000 ANET",
        quorumVotes: "50000 ANET",
        votingPeriodSeconds: Number(VOTING_PERIOD),
        timelockDelaySeconds: Number(TIMELOCK_DELAY),
      },
    },
    treasuryFundingTx: tx.hash,
  };

  fs.writeFileSync("/workspace/dao/deployments.json", JSON.stringify(deployment, null, 2));
  console.log("Saved /workspace/dao/deployments.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
