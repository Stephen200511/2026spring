import "dotenv/config";
import { network } from "hardhat";

async function main() {
  const { viem } = await network.create();
  const [deployer] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();

  console.log("Deploying CrowdFunding with account:", deployer.account.address);

  const balance = await publicClient.getBalance({ address: deployer.account.address });
  console.log("Account balance:", balance.toString(), "wei");

  const crowdFunding = await viem.deployContract("CrowdFunding");

  console.log("CrowdFunding deployed to:", crowdFunding.address);

  const owner = await crowdFunding.read.owner();
  console.log("Contract owner:", owner);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
