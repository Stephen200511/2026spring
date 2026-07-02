import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";

describe("CrowdFunding Concurrency", async function () {
  const { viem, networkHelpers } = await network.create();
  const DAY = 86400;

  async function deployFixture() {
    const crowdFunding = await viem.deployContract("CrowdFunding");
    const [w1, w2, w3, w4, w5] = await viem.getWalletClients();
    return { crowdFunding, wallets: [w1, w2, w3, w4, w5] };
  }

  async function futureDeadline() {
    const now = await networkHelpers.time.latest();
    return now + DAY;
  }

  it("Multiple donors donating to the same project", async function () {
    const { crowdFunding, wallets } = await deployFixture();
    const deadline = await futureDeadline();
    await crowdFunding.write.createProject(["P", "d", 10000n, BigInt(deadline), 0n, 0n]);

    for (const w of wallets) {
      const client = await viem.getWalletClient(w.account.address);
      await client.writeContract({ ...crowdFunding, functionName: "donate", args: [1n], value: 1000n });
    }

    const p = await crowdFunding.read.getProject([1n]);
    assert.equal(p.raisedAmount, 5000n);
  });

  it("Race to reach goal - excess added to pending", async function () {
    const { crowdFunding, wallets } = await deployFixture();
    const deadline = await futureDeadline();
    await crowdFunding.write.createProject(["P", "d", 3000n, BigInt(deadline), 0n, 0n]);

    const client2 = await viem.getWalletClient(wallets[1].account.address);

    await crowdFunding.write.donate([1n], { value: 1500n });
    await client2.writeContract({ ...crowdFunding, functionName: "donate", args: [1n], value: 2000n });

    const p = await crowdFunding.read.getProject([1n]);
    assert.equal(p.raisedAmount, 3000n);

    const pending = await crowdFunding.read.pendingWithdrawal([wallets[1].account.address]);
    assert.equal(pending, 500n);
  });

  it("Early donor race - first N unique addresses qualify", async function () {
    const { crowdFunding, wallets } = await deployFixture();
    const deadline = await futureDeadline();
    await crowdFunding.write.createProject(
      ["P", "d", 10000n, BigInt(deadline), 3n, 100n],
      
    );

    for (const w of wallets) {
      const client = await viem.getWalletClient(w.account.address);
      await client.writeContract({ ...crowdFunding, functionName: "donate", args: [1n], value: 100n });
    }

    const p = await crowdFunding.read.getProject([1n]);
    assert.equal(p.earlyDonorCount, 3n);

    assert.equal(await crowdFunding.read.isEarlyDonor([1n, wallets[0].account.address]), true);
    assert.equal(await crowdFunding.read.isEarlyDonor([1n, wallets[3].account.address]), false);
  });

  it("Same donor multiple times only counts once", async function () {
    const { crowdFunding, wallets } = await deployFixture();
    const deadline = await futureDeadline();
    await crowdFunding.write.createProject(
      ["P", "d", 10000n, BigInt(deadline), 3n, 100n],
      
    );

    for (let i = 0; i < 5; i++) {
      await crowdFunding.write.donate([1n], { value: 100n });
    }

    const p = await crowdFunding.read.getProject([1n]);
    assert.equal(p.earlyDonorCount, 1n);
  });

  it("Concurrent refunds from multiple donors after close", async function () {
    const { crowdFunding, wallets } = await deployFixture();
    const deadline = await futureDeadline();
    await crowdFunding.write.createProject(["P", "d", 10000n, BigInt(deadline), 0n, 0n]);

    for (const w of wallets) {
      const client = await viem.getWalletClient(w.account.address);
      await client.writeContract({ ...crowdFunding, functionName: "donate", args: [1n], value: 1000n });
    }

    await networkHelpers.time.increase(DAY + 1);
    await crowdFunding.write.closeProject([1n]);

    for (const w of wallets) {
      const client = await viem.getWalletClient(w.account.address);
      await client.writeContract({ ...crowdFunding, functionName: "refund", args: [1n] });
    }

    const pAfter = await crowdFunding.read.getProject([1n]);
    assert.equal(pAfter.raisedAmount, 0n);
  });

  it("Multiple early donors claiming rewards", async function () {
    const { crowdFunding, wallets } = await deployFixture();
    const deadline = await futureDeadline();
    await crowdFunding.write.createProject(
      ["P", "d", 5000n, BigInt(deadline), 3n, 100n],
      
    );

    for (let i = 0; i < 3; i++) {
      const client = await viem.getWalletClient(wallets[i].account.address);
      await client.writeContract({ ...crowdFunding, functionName: "donate", args: [1n], value: 2000n });
    }

    await networkHelpers.time.increase(DAY + 1);
    await crowdFunding.write.closeProject([1n]);

    for (let i = 0; i < 3; i++) {
      const client = await viem.getWalletClient(wallets[i].account.address);
      await client.writeContract({ ...crowdFunding, functionName: "claimEarlyDonorReward", args: [1n] });
    }

    for (let i = 0; i < 3; i++) {
      assert.equal(await crowdFunding.read.hasClaimedEarlyReward([1n, wallets[i].account.address]), true);
    }
  });

  it("Close project success - funds go to creator pending", async function () {
    const { crowdFunding, wallets } = await deployFixture();
    const deadline = await futureDeadline();
    await crowdFunding.write.createProject(["P", "d", 3000n, BigInt(deadline), 0n, 0n]);

    for (let i = 0; i < 3; i++) {
      const client = await viem.getWalletClient(wallets[i].account.address);
      await client.writeContract({ ...crowdFunding, functionName: "donate", args: [1n], value: 1000n });
    }

    await networkHelpers.time.increase(DAY + 1);

    const caller = await viem.getWalletClient(wallets[4].account.address);
    await caller.writeContract({ ...crowdFunding, functionName: "closeProject", args: [1n] });

    const p = await crowdFunding.read.getProject([1n]);
    assert.equal(p.closed, true);
    assert.equal(p.creatorPaid, true);

    const pending = await crowdFunding.read.pendingWithdrawal([wallets[0].account.address]);
    assert.equal(pending, 3000n);
  });

  it("Cannot donate to closed project", async function () {
    const { crowdFunding, wallets } = await deployFixture();
    const deadline = await futureDeadline();
    await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);
    await crowdFunding.write.donate([1n], { value: 500n });

    await networkHelpers.time.increase(DAY + 1);
    await crowdFunding.write.closeProject([1n]);

    const client2 = await viem.getWalletClient(wallets[1].account.address);
    await assert.rejects(
      () => client2.writeContract({ ...crowdFunding, functionName: "donate", args: [1n], value: 100n }),
      (err: Error) => { assert.ok(err.message.includes("project is closed")); return true; }
    );
  });


  it("Donations to non-existent project revert", async function () {
    const { crowdFunding } = await deployFixture();

    await assert.rejects(
      () => crowdFunding.write.donate([999n], { value: 100n }),
      (err: Error) => { assert.ok(err.message.includes("project does not exist")); return true; }
    );
  });

  it("Close non-existent project reverts", async function () {
    const { crowdFunding } = await deployFixture();

    await assert.rejects(
      () => crowdFunding.write.closeProject([999n]),
      (err: Error) => { assert.ok(err.message.includes("project does not exist")); return true; }
    );
  });
});
