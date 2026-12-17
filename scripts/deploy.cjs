const { ethers, network } = require("hardhat");

async function main() {
  const isMainnet = network.name === "arcMainnet";
  if (isMainnet && process.env.CONFIRM_MAINNET !== "true") {
    throw new Error(
      "Refusing mainnet deploy. Set CONFIRM_MAINNET=true in .env only after " +
        "audit, testnet soak, and the README mainnet checklist are complete."
    );
  }
  // Never trust the config alone: confirm the RPC really is the chain we
  // think it is before sending a deployment transaction.
  const actual = await ethers.provider.getNetwork();
  if (Number(actual.chainId) !== network.config.chainId) {
    throw new Error(
      `RPC chain mismatch: config says ${network.config.chainId}, RPC reports ${actual.chainId}. Refusing to deploy.`
    );
  }
  const [deployer] = await ethers.getSigners();
  if (!deployer) {
    throw new Error("No deployer account. Set PRIVATE_KEY in .env (dedicated deployer wallet).");
  }
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`Network:  ${network.name} (chain ${network.config.chainId})`);
  console.log(`Deployer: ${deployer.address}`);
  console.log(`Balance:  ${ethers.formatEther(balance)} USDC (native gas token)`);
  if (balance === 0n) {
    throw new Error(
      isMainnet
        ? "Deployer has no USDC. Fund it before deploying."
        : "Deployer has no testnet USDC. Get some from https://faucet.circle.com (select Arc Testnet)."
    );
  }

  const jar = await (await ethers.getContractFactory("CreatorTipJar")).deploy();
  const receipt = await jar.deploymentTransaction().wait(1);
  await jar.waitForDeployment();
  const address = await jar.getAddress();
  // Read back the fresh deployment before calling it done.
  const [deployedOwner, isPaused, creators] = await Promise.all([
    jar.owner(),
    jar.paused(),
    jar.creatorCount(),
  ]);
  if (deployedOwner !== deployer.address || isPaused || creators !== 0n) {
    throw new Error("Post-deploy checks failed: unexpected owner/paused/creatorCount.");
  }
  console.log(`Deploy block: ${receipt.blockNumber}`);
  console.log(`Owner: ${deployedOwner}, paused: ${isPaused}, creators: ${creators}`);
  console.log(`\nCreatorTipJar deployed: ${address}`);
  console.log("\nNext steps:");
  console.log(`  1. Set VITE_TIPJAR_ADDRESS=${address} in .env`);
  console.log(`  2. Set VITE_ARC_NETWORK=${isMainnet ? "mainnet" : "testnet"} in .env`);
  console.log("  3. Verify the contract source on the Arc explorer");
  console.log("  4. Run a small live test: register, tip, membership, goal + refund");
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
