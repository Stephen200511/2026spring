import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";

describe("CrowdFunding", async function () {
  const { viem, networkHelpers } = await network.create();
  const publicClient = await viem.getPublicClient();
  const DAY = 86400;

  async function deployFixture() {
    const crowdFunding = await viem.deployContract("CrowdFunding");
    const [wallet1, wallet2, wallet3] = await viem.getWalletClients();
    return { crowdFunding, wallet1, wallet2, wallet3 };
  }

  async function futureDeadline() {
    const now = await networkHelpers.time.latest();
    return now + DAY;
  }

  // ============ Project Creation ============

  describe("Project Creation", function () {
    it("Should create a project with correct info", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();

      await crowdFunding.write.createProject(["Test", "desc", 1000n, BigInt(deadline), 0n, 0n]);
      const p = await crowdFunding.read.getProject([1n]);

      assert.equal(p.id, 1n);
      assert.equal(p.name, "Test");
      assert.equal(p.raisedAmount, 0n);
      assert.equal(p.closed, false);
      assert.equal(p.creatorPaid, false);
    });

    it("Should create project with early donor config", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();

      await crowdFunding.write.createProject(
        ["Test", "desc", 1000n, BigInt(deadline), 3n, 100n],
        
      );
      const p = await crowdFunding.read.getProject([1n]);

      assert.equal(p.earlyDonorLimit, 3n);
      assert.equal(p.earlyDonorReward, 100n);
      
    });

    it("Should reject reward exceeding goal", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();

      await assert.rejects(
        () => crowdFunding.write.createProject(["Test", "desc", 100n, BigInt(deadline), 3n, 100n]),
        (err: Error) => { assert.ok(err.message.includes("reward exceeds goal")); return true; }
      );
    });

    it("Should create project with early donor config", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();

      await crowdFunding.write.createProject(["Test", "desc", 1000n, BigInt(deadline), 2n, 50n]);
      const p = await crowdFunding.read.getProject([1n]);
      assert.equal(p.earlyDonorLimit, 2n);
      assert.equal(p.earlyDonorReward, 50n);
    });

    it("Should reject empty name", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();

      await assert.rejects(
        () => crowdFunding.write.createProject(["", "desc", 100n, BigInt(deadline), 0n, 0n]),
        (err: Error) => { assert.ok(err.message.includes("name must not be empty")); return true; }
      );
    });

    it("Should reject zero goal", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();

      await assert.rejects(
        () => crowdFunding.write.createProject(["P", "desc", 0n, BigInt(deadline), 0n, 0n]),
        (err: Error) => { assert.ok(err.message.includes("goal amount must be greater than 0")); return true; }
      );
    });

    it("Should reject past deadline", async function () {
      const { crowdFunding } = await deployFixture();
      const now = await networkHelpers.time.latest();

      await assert.rejects(
        () => crowdFunding.write.createProject(["P", "desc", 100n, BigInt(now - DAY), 0n, 0n]),
        (err: Error) => { assert.ok(err.message.includes("deadline must be in the future")); return true; }
      );
    });
  });

  // ============ Donation ============

  describe("Donation", function () {
    it("Should accept donation and update raisedAmount", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);

      await crowdFunding.write.donate([1n], { value: 500n });
      const p = await crowdFunding.read.getProject([1n]);
      assert.equal(p.raisedAmount, 500n);
    });

    it("Should record donation details and donor total", async function () {
      const { crowdFunding, wallet1 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);

      await crowdFunding.write.donate([1n], { value: 300n });
      await crowdFunding.write.donate([1n], { value: 200n });

      const [donations, total] = await crowdFunding.read.getDonations([1n, 0n, 10n]);
      assert.equal(total, 2n);
      assert.equal(donations[0].amount, 300n);
      assert.equal(donations[1].amount, 200n);

      const donorTotal = await crowdFunding.read.getDonorTotal([1n, wallet1.account.address]);
      assert.equal(donorTotal, 500n);
    });

    it("Should reject donation after deadline", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);

      await networkHelpers.time.increase(DAY + 1);

      await assert.rejects(
        () => crowdFunding.write.donate([1n], { value: 100n }),
        (err: Error) => { assert.ok(err.message.includes("project has ended")); return true; }
      );
    });

    it("Should reject donation when goal already reached", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);

      await crowdFunding.write.donate([1n], { value: 1000n });

      await assert.rejects(
        () => crowdFunding.write.donate([1n], { value: 1n }),
        (err: Error) => { assert.ok(err.message.includes("goal already reached")); return true; }
      );
    });

    it("Should reject zero donation", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);

      await assert.rejects(
        () => crowdFunding.write.donate([1n], { value: 0n }),
        (err: Error) => { assert.ok(err.message.includes("donation must be greater than 0")); return true; }
      );
    });

    it("Should add excess to pending withdrawal", async function () {
      const { crowdFunding, wallet1 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);

      await crowdFunding.write.donate([1n], { value: 1500n });

      const p = await crowdFunding.read.getProject([1n]);
      assert.equal(p.raisedAmount, 1000n);

      const pending = await crowdFunding.read.pendingWithdrawal([wallet1.account.address]);
      assert.equal(pending, 500n);
    });

    it("Should emit Donated event", async function () {
      const { crowdFunding, wallet1 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);

      await viem.assertions.emitWithArgs(
        crowdFunding.write.donate([1n], { value: 500n }),
        crowdFunding,
        "Donated",
        [1n, wallet1.account.address, 500n]
      );
    });
  });

  // ============ Early Donor ============

  describe("Early Donor", function () {
    it("Should qualify first N donors as early donors", async function () {
      const { crowdFunding, wallet1, wallet2 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(
        ["P", "d", 10000n, BigInt(deadline), 2n, 100n],
        
      );

      await crowdFunding.write.donate([1n], { value: 100n });
      const wallet2Client = await viem.getWalletClient(wallet2.account.address);
      await wallet2Client.writeContract({ ...crowdFunding, functionName: "donate", args: [1n], value: 100n });

      assert.equal(await crowdFunding.read.isEarlyDonor([1n, wallet1.account.address]), true);
      assert.equal(await crowdFunding.read.isEarlyDonor([1n, wallet2.account.address]), true);

      const p = await crowdFunding.read.getProject([1n]);
      assert.equal(p.earlyDonorCount, 2n);
    });

    it("Should not qualify donors beyond limit", async function () {
      const { crowdFunding, wallet1, wallet2, wallet3 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(
        ["P", "d", 10000n, BigInt(deadline), 2n, 100n],
        
      );

      await crowdFunding.write.donate([1n], { value: 100n });
      const wallet2Client = await viem.getWalletClient(wallet2.account.address);
      await wallet2Client.writeContract({ ...crowdFunding, functionName: "donate", args: [1n], value: 100n });
      const wallet3Client = await viem.getWalletClient(wallet3.account.address);
      await wallet3Client.writeContract({ ...crowdFunding, functionName: "donate", args: [1n], value: 100n });

      assert.equal(await crowdFunding.read.isEarlyDonor([1n, wallet3.account.address]), false);
    });

    it("Should count same address only once", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(
        ["P", "d", 10000n, BigInt(deadline), 3n, 100n],
        
      );

      await crowdFunding.write.donate([1n], { value: 100n });
      await crowdFunding.write.donate([1n], { value: 100n });

      const p = await crowdFunding.read.getProject([1n]);
      assert.equal(p.earlyDonorCount, 1n);
    });
  });

  // ============ Claim Early Donor Reward ============

  describe("Claim Early Donor Reward", function () {
    it("Should allow early donor to claim reward after successful close", async function () {
      const { crowdFunding, wallet1 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(
        ["P", "d", 1000n, BigInt(deadline), 3n, 100n],
        
      );

      await crowdFunding.write.donate([1n], { value: 1000n });

      await networkHelpers.time.increase(DAY + 1);
      await crowdFunding.write.closeProject([1n]);

      await crowdFunding.write.claimEarlyDonorReward([1n]);

      assert.equal(await crowdFunding.read.hasClaimedEarlyReward([1n, wallet1.account.address]), true);

      const pending = await crowdFunding.read.pendingWithdrawal([wallet1.account.address]);
      assert.equal(pending, 800n);
    });

    it("Should reject claim before project closed", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(
        ["P", "d", 1000n, BigInt(deadline), 3n, 100n],
        
      );

      await crowdFunding.write.donate([1n], { value: 1000n });

      await assert.rejects(
        () => crowdFunding.write.claimEarlyDonorReward([1n]),
        (err: Error) => { assert.ok(err.message.includes("project not closed yet")); return true; }
      );
    });

    it("Should reject claim when goal not reached", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(
        ["P", "d", 1000n, BigInt(deadline), 3n, 100n],
        
      );

      await crowdFunding.write.donate([1n], { value: 500n });

      await networkHelpers.time.increase(DAY + 1);
      await crowdFunding.write.closeProject([1n]);

      await assert.rejects(
        () => crowdFunding.write.claimEarlyDonorReward([1n]),
        (err: Error) => { assert.ok(err.message.includes("goal not reached")); return true; }
      );
    });

    it("Should reject claim by non-early donor", async function () {
      const { crowdFunding, wallet3 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 1n, 100n]);

      await crowdFunding.write.donate([1n], { value: 1000n });

      await networkHelpers.time.increase(DAY + 1);
      await crowdFunding.write.closeProject([1n]);

      const wallet3Client = await viem.getWalletClient(wallet3.account.address);
      await assert.rejects(
        () => wallet3Client.writeContract({ ...crowdFunding, functionName: "claimEarlyDonorReward", args: [1n] }),
        (err: Error) => { assert.ok(err.message.includes("not an early donor")); return true; }
      );
    });

    it("Should reject double claim", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(
        ["P", "d", 1000n, BigInt(deadline), 3n, 100n],
        
      );

      await crowdFunding.write.donate([1n], { value: 1000n });

      await networkHelpers.time.increase(DAY + 1);
      await crowdFunding.write.closeProject([1n]);
      await crowdFunding.write.claimEarlyDonorReward([1n]);

      await assert.rejects(
        () => crowdFunding.write.claimEarlyDonorReward([1n]),
        (err: Error) => { assert.ok(err.message.includes("already claimed")); return true; }
      );
    });
  });

  // ============ Close Project ============

  describe("Close Project", function () {
    it("Should close successful project and add funds to creator pending", async function () {
      const { crowdFunding, wallet1, wallet2 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);
      await crowdFunding.write.donate([1n], { value: 1000n });

      await networkHelpers.time.increase(DAY + 1);

      const wallet2Client = await viem.getWalletClient(wallet2.account.address);
      await wallet2Client.writeContract({ ...crowdFunding, functionName: "closeProject", args: [1n] });

      const p = await crowdFunding.read.getProject([1n]);
      assert.equal(p.closed, true);
      assert.equal(p.creatorPaid, true);

      const pending = await crowdFunding.read.pendingWithdrawal([wallet1.account.address]);
      assert.equal(pending, 1000n);
    });

    it("Should close failed project and enable refunds", async function () {
      const { crowdFunding, wallet1 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);
      await crowdFunding.write.donate([1n], { value: 500n });

      await networkHelpers.time.increase(DAY + 1);
      await crowdFunding.write.closeProject([1n]);

      await crowdFunding.write.refund([1n]);
      const donorTotal = await crowdFunding.read.getDonorTotal([1n, wallet1.account.address]);
      assert.equal(donorTotal, 0n);
    });

    it("Should reject close before deadline", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);

      await assert.rejects(
        () => crowdFunding.write.closeProject([1n]),
        (err: Error) => { assert.ok(err.message.includes("deadline not reached")); return true; }
      );
    });

    it("Should reject close if already closed", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);
      await crowdFunding.write.donate([1n], { value: 1000n });

      await networkHelpers.time.increase(DAY + 1);
      await crowdFunding.write.closeProject([1n]);

      await assert.rejects(
        () => crowdFunding.write.closeProject([1n]),
        (err: Error) => { assert.ok(err.message.includes("project already closed")); return true; }
      );
    });
  });

  // ============ Refund ============

  describe("Refund", function () {
    it("Should allow refund after project closed as failed", async function () {
      const { crowdFunding, wallet1 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);
      await crowdFunding.write.donate([1n], { value: 500n });

      await networkHelpers.time.increase(DAY + 1);
      await crowdFunding.write.closeProject([1n]);

      await crowdFunding.write.refund([1n]);
      const donorTotal = await crowdFunding.read.getDonorTotal([1n, wallet1.account.address]);
      assert.equal(donorTotal, 0n);

      const pending = await crowdFunding.read.pendingWithdrawal([wallet1.account.address]);
      assert.equal(pending, 500n);
    });

    it("Should reject refund before project closed", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);
      await crowdFunding.write.donate([1n], { value: 500n });

      await assert.rejects(
        () => crowdFunding.write.refund([1n]),
        (err: Error) => { assert.ok(err.message.includes("project not closed yet")); return true; }
      );
    });

    it("Should reject refund when goal was reached", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);
      await crowdFunding.write.donate([1n], { value: 1000n });

      await networkHelpers.time.increase(DAY + 1);
      await crowdFunding.write.closeProject([1n]);

      await assert.rejects(
        () => crowdFunding.write.refund([1n]),
        (err: Error) => { assert.ok(err.message.includes("goal was reached, no refund")); return true; }
      );
    });

    it("Should reject refund with no donations", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);

      await networkHelpers.time.increase(DAY + 1);
      await crowdFunding.write.closeProject([1n]);

      await assert.rejects(
        () => crowdFunding.write.refund([1n]),
        (err: Error) => { assert.ok(err.message.includes("no donations to refund")); return true; }
      );
    });
  });

  // ============ Pending Withdrawal ============

  describe("Pending Withdrawal", function () {
    it("Should allow user to withdraw pending funds", async function () {
      const { crowdFunding, wallet1 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);
      await crowdFunding.write.donate([1n], { value: 1500n });

      const pendingBefore = await crowdFunding.read.pendingWithdrawal([wallet1.account.address]);
      assert.equal(pendingBefore, 500n);

      await crowdFunding.write.withdrawPending();

      const pendingAfter = await crowdFunding.read.pendingWithdrawal([wallet1.account.address]);
      assert.equal(pendingAfter, 0n);
    });

    it("Should reject withdraw when nothing pending", async function () {
      const { crowdFunding } = await deployFixture();

      await assert.rejects(
        () => crowdFunding.write.withdrawPending(),
        (err: Error) => { assert.ok(err.message.includes("nothing to withdraw")); return true; }
      );
    });
  });

  // ============ View Functions ============

  describe("View Functions", function () {
    it("Should return project count", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();

      await crowdFunding.write.createProject(["P1", "d", 100n, BigInt(deadline), 0n, 0n]);
      await crowdFunding.write.createProject(["P2", "d", 200n, BigInt(deadline), 0n, 0n]);

      assert.equal(await crowdFunding.read.projectCount(), 2n);
    });

    it("Should return donor list with amounts", async function () {
      const { crowdFunding, wallet2 } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 1000n, BigInt(deadline), 0n, 0n]);

      await crowdFunding.write.donate([1n], { value: 300n });

      const wallet2Client = await viem.getWalletClient(wallet2.account.address);
      await wallet2Client.writeContract({ ...crowdFunding, functionName: "donate", args: [1n], value: 700n });

      const [donors, amounts, total] = await crowdFunding.read.getProjectDonors([1n, 0n, 10n]);
      assert.equal(total, 2n);
      assert.equal(amounts[0], 300n);
      assert.equal(amounts[1], 700n);
    });

    it("Should paginate donations", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();
      await crowdFunding.write.createProject(["P", "d", 10000n, BigInt(deadline), 0n, 0n]);

      for (let i = 0; i < 5; i++) {
        await crowdFunding.write.donate([1n], { value: 100n });
      }

      const [page1, total1] = await crowdFunding.read.getDonations([1n, 0n, 2n]);
      assert.equal(total1, 5n);
      assert.equal(page1.length, 2);

      const [page2] = await crowdFunding.read.getDonations([1n, 2n, 2n]);
      assert.equal(page2.length, 2);

      const [page3] = await crowdFunding.read.getDonations([1n, 4n, 2n]);
      assert.equal(page3.length, 1);
    });

    it("Should report ongoing projects", async function () {
      const { crowdFunding } = await deployFixture();
      const deadline = await futureDeadline();

      await crowdFunding.write.createProject(["P1", "d", 100n, BigInt(deadline), 0n, 0n]);
      await crowdFunding.write.createProject(["P2", "d", 100n, BigInt(deadline), 0n, 0n]);
      await crowdFunding.write.donate([1n], { value: 100n });

      const [ongoing, total] = await crowdFunding.read.getOngoingProjects([0n, 10n]);
      assert.equal(total, 1n);
      assert.equal(ongoing[0].name, "P2");
    });
  });
});
