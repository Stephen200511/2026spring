import { network } from "hardhat";

async function main() {
  const { viem } = await network.create();
  const [wallet1, wallet2] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();

  const crowdFunding = await viem.deployContract("CrowdFunding");
  console.log("CrowdFunding deployed at:", crowdFunding.address);

  const deadline = Math.floor(Date.now() / 1000) + 86400;
  const goalAmount = 1000000000000000000n;
  const earlyDonorLimit = 3n;
  const earlyDonorReward = 10000000000000000n;
  const rewardPool = earlyDonorLimit * earlyDonorReward;

  console.log("\n--- Creating Project ---");
  const tx = await crowdFunding.write.createProject([
    "My Crowdfund",
    "A test crowdfunding project",
    goalAmount,
    BigInt(deadline),
    earlyDonorLimit,
    earlyDonorReward,
  ], { value: rewardPool });

  const receipt = await publicClient.getTransactionReceipt({ hash: tx });
  console.log("Project created, tx:", receipt.transactionHash);

  const project = await crowdFunding.read.getProject([1n]);
  console.log("Project:", {
    id: project.id.toString(),
    name: project.name,
    goal: project.goalAmount.toString(),
    raised: project.raisedAmount.toString(),
    earlyDonorLimit: project.earlyDonorLimit.toString(),
    earlyDonorReward: project.earlyDonorReward.toString(),
  });

  console.log("\n--- Donating ---");
  await crowdFunding.write.donate([1n], { value: 500000000000000000n });
  console.log("wallet1 donated 0.5 ETH");

  await wallet2.writeContract({
    address: crowdFunding.address,
    abi: crowdFunding.abi,
    functionName: "donate",
    args: [1n],
    value: 600000000000000000n,
  });
  console.log("wallet2 donated 0.6 ETH");

  const updated = await crowdFunding.read.getProject([1n]);
  console.log("Raised:", updated.raisedAmount.toString(), "wei");

  const isEarly1 = await crowdFunding.read.isEarlyDonor([1n, wallet1.account.address]);
  const isEarly2 = await crowdFunding.read.isEarlyDonor([1n, wallet2.account.address]);
  console.log("wallet1 is early donor:", isEarly1);
  console.log("wallet2 is early donor:", isEarly2);

  const remaining = await crowdFunding.read.getRemainingEarlyDonorSlots([1n]);
  console.log("Remaining early donor slots:", remaining.toString());
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
