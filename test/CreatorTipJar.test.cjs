const { expect } = require("chai");
const { ethers } = require("hardhat");

const USDC = (n) => ethers.parseEther(String(n)); // Arc native USDC: 18 decimals
const DAY = 24 * 60 * 60;

async function latestTime() {
  const block = await ethers.provider.getBlock("latest");
  return block.timestamp;
}
async function increaseTime(seconds) {
  await ethers.provider.send("evm_increaseTime", [seconds]);
  await ethers.provider.send("evm_mine", []);
}

describe("CreatorTipJar", function () {
  let jar, owner, creator, fan, fan2, stranger;

  beforeEach(async function () {
    [owner, creator, fan, fan2, stranger] = await ethers.getSigners();
    jar = await (await ethers.getContractFactory("CreatorTipJar")).deploy();
    await jar.connect(creator).registerCreator("savannakin", "SavannaKin Wildlife", "Wildlife stories", "Wildlife");
  });

  describe("registration", function () {
    it("registers a creator and exposes the profile", async function () {
      const c = await jar.getCreator("savannakin");
      expect(c.payout).to.equal(creator.address);
      expect(c.displayName).to.equal("SavannaKin Wildlife");
      expect(await jar.creatorCount()).to.equal(1n);
      expect(await jar.handleOf(creator.address)).to.equal("savannakin");
      expect(await jar.getHandles(0, 10)).to.deep.equal(["savannakin"]);
    });

    it("rejects duplicate handles and second profiles", async function () {
      await expect(
        jar.connect(fan).registerCreator("savannakin", "Copy", "", "Wildlife")
      ).to.be.revertedWithCustomError(jar, "HandleTaken");
      await expect(
        jar.connect(creator).registerCreator("another", "Again", "", "Wildlife")
      ).to.be.revertedWithCustomError(jar, "AlreadyRegistered");
    });

    it("validates handle format", async function () {
      for (const bad of ["ab", "HasCaps", "with space", "dash-name", "a".repeat(25), "emoji🔥x"]) {
        await expect(
          jar.connect(fan).registerCreator(bad, "Name", "", "Art")
        ).to.be.revertedWithCustomError(jar, "InvalidHandle");
      }
      await jar.connect(fan).registerCreator("ok_handle1", "Name", "", "Art");
      expect(await jar.creatorExists("ok_handle1")).to.equal(true);
    });

    it("lets creators update their profile, strangers cannot", async function () {
      await jar.connect(creator).updateProfile("SavannaKin", "New bio", "Nature");
      expect((await jar.getCreator("savannakin")).bio).to.equal("New bio");
      await expect(
        jar.connect(stranger).updateProfile("Hacked", "", "Nature")
      ).to.be.revertedWithCustomError(jar, "CreatorNotFound");
    });

    it("paginates handles", async function () {
      await jar.connect(fan).registerCreator("artist_one", "A", "", "Art");
      await jar.connect(fan2).registerCreator("music_two", "M", "", "Music");
      expect(await jar.getHandles(1, 1)).to.deep.equal(["artist_one"]);
      expect(await jar.getHandles(99, 10)).to.deep.equal([]);
    });
  });

  describe("tips", function () {
    it("forwards tips directly to the creator and tracks stats", async function () {
      const before = await ethers.provider.getBalance(creator.address);
      await expect(jar.connect(fan).tip("savannakin", "Love the lions!", { value: USDC(5) }))
        .to.emit(jar, "TipSent")
        .withArgs(ethers.keccak256(ethers.toUtf8Bytes("savannakin")), "savannakin", fan.address, creator.address, USDC(5), "Love the lions!");
      expect(await ethers.provider.getBalance(creator.address)).to.equal(before + USDC(5));
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(0n);

      await jar.connect(fan).tip("savannakin", "", { value: USDC(1) });
      await jar.connect(fan2).tip("savannakin", "", { value: USDC(2) });
      const c = await jar.getCreator("savannakin");
      expect(c.totalTipsReceived).to.equal(USDC(8));
      expect(c.tipCount).to.equal(3n);
      expect(c.supporterCount).to.equal(2n); // fan counted once
      expect(await jar.isSupporter("savannakin", fan.address)).to.equal(true);
    });

    it("rejects zero tips, unknown creators and over-long messages", async function () {
      await expect(jar.connect(fan).tip("savannakin", "", { value: 0 }))
        .to.be.revertedWithCustomError(jar, "InvalidAmount");
      await expect(jar.connect(fan).tip("nobody", "", { value: USDC(1) }))
        .to.be.revertedWithCustomError(jar, "CreatorNotFound");
      await expect(jar.connect(fan).tip("savannakin", "x".repeat(281), { value: USDC(1) }))
        .to.be.revertedWithCustomError(jar, "MessageTooLong");
    });

    it("rejects plain transfers so funds cannot get trapped", async function () {
      await expect(
        fan.sendTransaction({ to: await jar.getAddress(), value: USDC(1) })
      ).to.be.revertedWithCustomError(jar, "InvalidAmount");
    });
  });

  describe("membership tiers", function () {
    beforeEach(async function () {
      await jar.connect(creator).setTier(0, "Supporter", USDC(3), 30, true);
      await jar.connect(creator).setTier(1, "Patron", USDC(10), 30, true);
    });

    it("sells memberships, pays the creator and tracks expiry", async function () {
      const before = await ethers.provider.getBalance(creator.address);
      await jar.connect(fan).buyMembership("savannakin", 0, { value: USDC(3) });
      expect(await ethers.provider.getBalance(creator.address)).to.equal(before + USDC(3));
      expect(await jar.isMember("savannakin", fan.address)).to.equal(true);
      const expiry = await jar.membershipExpiry(
        ethers.keccak256(ethers.toUtf8Bytes("savannakin")), fan.address
      );
      expect(Number(expiry)).to.be.closeTo((await latestTime()) + 30 * DAY, 120);
      expect((await jar.getCreator("savannakin")).totalMembershipRevenue).to.equal(USDC(3));
    });

    it("renewal extends from current expiry; expired membership restarts", async function () {
      await jar.connect(fan).buyMembership("savannakin", 0, { value: USDC(3) });
      const key = ethers.keccak256(ethers.toUtf8Bytes("savannakin"));
      const first = await jar.membershipExpiry(key, fan.address);
      await jar.connect(fan).buyMembership("savannakin", 0, { value: USDC(3) });
      expect(await jar.membershipExpiry(key, fan.address)).to.equal(first + BigInt(30 * DAY));

      await increaseTime(61 * DAY);
      expect(await jar.isMember("savannakin", fan.address)).to.equal(false);
      await jar.connect(fan).buyMembership("savannakin", 1, { value: USDC(10) });
      expect(await jar.isMember("savannakin", fan.address)).to.equal(true);
    });

    it("enforces exact price, active tier and tier limits", async function () {
      await expect(jar.connect(fan).buyMembership("savannakin", 0, { value: USDC(2) }))
        .to.be.revertedWithCustomError(jar, "WrongPayment");
      await expect(jar.connect(fan).buyMembership("savannakin", 2, { value: USDC(1) }))
        .to.be.revertedWithCustomError(jar, "TierInactive");
      await expect(jar.connect(creator).setTier(3, "Nope", USDC(1), 30, true))
        .to.be.revertedWithCustomError(jar, "InvalidTier");
      await expect(jar.connect(stranger).setTier(0, "Nope", USDC(1), 30, true))
        .to.be.revertedWithCustomError(jar, "CreatorNotFound");
    });
  });

  describe("funding goals", function () {
    let goalId, deadline;
    beforeEach(async function () {
      deadline = (await latestTime()) + 7 * DAY;
      await jar.connect(creator).createGoal("New camera for wildlife films", USDC(100), deadline);
      goalId = 0;
    });

    it("escrows contributions and lets the creator withdraw when funded", async function () {
      await jar.connect(fan).contribute(goalId, { value: USDC(60) });
      await jar.connect(fan2).contribute(goalId, { value: USDC(50) }); // overshoot allowed
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(USDC(110));

      const before = await ethers.provider.getBalance(creator.address);
      const tx = await jar.connect(creator).withdrawGoal(goalId);
      const receipt = await tx.wait();
      const gas = receipt.gasUsed * receipt.gasPrice;
      expect(await ethers.provider.getBalance(creator.address)).to.equal(before + USDC(110) - gas);
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(0n);
      await expect(jar.connect(creator).withdrawGoal(goalId))
        .to.be.revertedWithCustomError(jar, "GoalClosed");
      await expect(jar.connect(fan).claimRefund(goalId))
        .to.be.revertedWithCustomError(jar, "GoalNotRefundable");
    });

    it("refunds every contributor in full when the goal fails", async function () {
      await jar.connect(fan).contribute(goalId, { value: USDC(40) });
      await jar.connect(fan2).contribute(goalId, { value: USDC(10) });
      await expect(jar.connect(fan).claimRefund(goalId))
        .to.be.revertedWithCustomError(jar, "GoalNotRefundable");

      await increaseTime(8 * DAY);
      await expect(jar.connect(creator).withdrawGoal(goalId))
        .to.be.revertedWithCustomError(jar, "GoalNotFunded");

      const fanBefore = await ethers.provider.getBalance(fan.address);
      const tx = await jar.connect(fan).claimRefund(goalId);
      const receipt = await tx.wait();
      expect(await ethers.provider.getBalance(fan.address))
        .to.equal(fanBefore + USDC(40) - receipt.gasUsed * receipt.gasPrice);
      await jar.connect(fan2).claimRefund(goalId);
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(0n);
      await expect(jar.connect(fan).claimRefund(goalId))
        .to.be.revertedWithCustomError(jar, "NothingToRefund");
    });

    it("cancelled goals refund immediately", async function () {
      await jar.connect(fan).contribute(goalId, { value: USDC(25) });
      await expect(jar.connect(fan).cancelGoal(goalId))
        .to.be.revertedWithCustomError(jar, "NotGoalCreator");
      await jar.connect(creator).cancelGoal(goalId);
      await jar.connect(fan).claimRefund(goalId);
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(0n);
      await expect(jar.connect(fan).contribute(goalId, { value: USDC(1) }))
        .to.be.revertedWithCustomError(jar, "GoalClosed");
    });

    it("validates goal creation and contributions", async function () {
      const now = await latestTime();
      await expect(jar.connect(creator).createGoal("Past", USDC(1), now - 10))
        .to.be.revertedWithCustomError(jar, "InvalidDeadline");
      await expect(jar.connect(creator).createGoal("Too long", USDC(1), now + 181 * DAY))
        .to.be.revertedWithCustomError(jar, "InvalidDeadline");
      await expect(jar.connect(creator).createGoal("Zero", 0, now + DAY))
        .to.be.revertedWithCustomError(jar, "InvalidAmount");
      await expect(jar.connect(stranger).createGoal("Nope", USDC(1), now + DAY))
        .to.be.revertedWithCustomError(jar, "CreatorNotFound");
      await expect(jar.connect(fan).contribute(999, { value: USDC(1) }))
        .to.be.revertedWithCustomError(jar, "GoalNotFound");
      await expect(jar.connect(fan).contribute(goalId, { value: 0 }))
        .to.be.revertedWithCustomError(jar, "InvalidAmount");
      await increaseTime(8 * DAY);
      await expect(jar.connect(fan).contribute(goalId, { value: USDC(1) }))
        .to.be.revertedWithCustomError(jar, "GoalClosed");
    });

    it("only the goal creator can withdraw", async function () {
      await jar.connect(fan).contribute(goalId, { value: USDC(100) });
      await expect(jar.connect(fan).withdrawGoal(goalId))
        .to.be.revertedWithCustomError(jar, "NotGoalCreator");
      await expect(jar.connect(owner).withdrawGoal(goalId))
        .to.be.revertedWithCustomError(jar, "NotGoalCreator");
    });
  });

  describe("pause & ownership", function () {
    it("pause blocks new activity but never refunds or funded withdrawals", async function () {
      const deadline = (await latestTime()) + 7 * DAY;
      await jar.connect(creator).createGoal("Goal A", USDC(10), deadline);
      await jar.connect(creator).createGoal("Goal B", USDC(100), deadline);
      await jar.connect(fan).contribute(0, { value: USDC(10) }); // funded
      await jar.connect(fan).contribute(1, { value: USDC(5) }); // will fail

      await expect(jar.connect(stranger).setPaused(true))
        .to.be.revertedWithCustomError(jar, "NotOwner");
      await jar.connect(owner).setPaused(true);

      await expect(jar.connect(fan).tip("savannakin", "", { value: USDC(1) }))
        .to.be.revertedWithCustomError(jar, "ContractPaused");
      await expect(jar.connect(fan).contribute(1, { value: USDC(1) }))
        .to.be.revertedWithCustomError(jar, "ContractPaused");

      // Funded withdrawal still works while paused.
      await jar.connect(creator).withdrawGoal(0);
      // Refund still works while paused.
      await increaseTime(8 * DAY);
      await jar.connect(fan).claimRefund(1);
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(0n);
    });

    it("ownership moves in two steps so a typo cannot lose the pause switch", async function () {
      await expect(jar.connect(owner).transferOwnership(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(jar, "ZeroAddress");
      await jar.connect(owner).transferOwnership(stranger.address);
      // Nothing has moved yet, and only the pending owner can accept.
      expect(await jar.owner()).to.equal(owner.address);
      expect(await jar.pendingOwner()).to.equal(stranger.address);
      await expect(jar.connect(fan).acceptOwnership())
        .to.be.revertedWithCustomError(jar, "NotPendingOwner");
      await jar.connect(stranger).acceptOwnership();
      expect(await jar.owner()).to.equal(stranger.address);
      expect(await jar.pendingOwner()).to.equal(ethers.ZeroAddress);
    });

    it("a pending ownership transfer can be cancelled", async function () {
      await jar.connect(owner).transferOwnership(stranger.address);
      await jar.connect(owner).cancelOwnershipTransfer();
      await expect(jar.connect(stranger).acceptOwnership())
        .to.be.revertedWithCustomError(jar, "NotPendingOwner");
      expect(await jar.owner()).to.equal(owner.address);
    });
  });

  describe("reentrancy", function () {
    it("blocks re-entry during refunds and withdrawals", async function () {
      const Attacker = await ethers.getContractFactory("ReentrantAttacker");
      const attacker = await Attacker.deploy(await jar.getAddress());
      await attacker.register("attacker");
      const deadline = (await latestTime()) + DAY;

      // Attacker contributes to a goal that will fail, then refunds.
      await jar.connect(creator).createGoal("Fail goal", USDC(100), deadline);
      await fan.sendTransaction({ to: await attacker.getAddress(), value: USDC(10) });
      await attacker.contribute(0, { value: USDC(10) });
      await increaseTime(2 * DAY);
      await attacker.refund();
      expect((await attacker.reentryAttempts()) > 0n).to.equal(true);
      expect(await attacker.reentrySuccesses()).to.equal(0n);
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(0n);

      // Attacker is a creator with a funded goal, then withdraws.
      const deadline2 = (await latestTime()) + DAY;
      await attacker.createGoal(USDC(5), deadline2);
      await jar.connect(fan).contribute(1, { value: USDC(5) });
      await attacker.withdraw();
      expect(await attacker.reentrySuccesses()).to.equal(0n);
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(0n);
    });
  });

  describe("security hardening", function () {
    it("blocks self-tips, self-memberships and self-funded goals", async function () {
      await jar.connect(creator).setTier(0, "Supporter", USDC(3), 30, true);
      await expect(jar.connect(creator).tip("savannakin", "me", { value: USDC(1) }))
        .to.be.revertedWithCustomError(jar, "SelfSupport");
      await expect(jar.connect(creator).buyMembership("savannakin", 0, { value: USDC(3) }))
        .to.be.revertedWithCustomError(jar, "SelfSupport");
      const deadline = (await latestTime()) + 7 * DAY;
      await jar.connect(creator).createGoal("Goal", USDC(10), deadline);
      await expect(jar.connect(creator).contribute(0, { value: USDC(10) }))
        .to.be.revertedWithCustomError(jar, "SelfSupport");
      const c = await jar.getCreator("savannakin");
      expect(c.totalTipsReceived).to.equal(0n);
      expect(c.supporterCount).to.equal(0n);
    });

    it("rejects reserved and digit-first handles, and blank profiles", async function () {
      for (const bad of ["admin", "support", "jarful", "official"]) {
        await expect(jar.connect(fan).registerCreator(bad, "Name", "", "Art"))
          .to.be.revertedWithCustomError(jar, "ReservedHandle");
      }
      for (const bad of ["1abc", "_abc"]) {
        await expect(jar.connect(fan).registerCreator(bad, "Name", "", "Art"))
          .to.be.revertedWithCustomError(jar, "InvalidHandle");
      }
      await expect(jar.connect(fan).registerCreator("fine_name", "   ", "", "Art"))
        .to.be.revertedWithCustomError(jar, "InvalidProfile");
      await expect(jar.connect(fan).registerCreator("fine_name", "Name", "", " "))
        .to.be.revertedWithCustomError(jar, "InvalidProfile");
    });

    it("creator can move payouts to a new wallet; strangers cannot", async function () {
      await expect(jar.connect(stranger).setPayoutAddress(stranger.address))
        .to.be.revertedWithCustomError(jar, "CreatorNotFound");
      await expect(jar.connect(creator).setPayoutAddress(ethers.ZeroAddress))
        .to.be.revertedWithCustomError(jar, "ZeroAddress");
      await expect(jar.connect(creator).setPayoutAddress(await jar.getAddress()))
        .to.be.revertedWithCustomError(jar, "ZeroAddress");
      await jar.connect(creator).setPayoutAddress(fan2.address);
      const before = await ethers.provider.getBalance(fan2.address);
      await jar.connect(fan).tip("savannakin", "", { value: USDC(2) });
      expect(await ethers.provider.getBalance(fan2.address)).to.equal(before + USDC(2));
      // The payout wallet cannot tip itself either.
      await expect(jar.connect(fan2).tip("savannakin", "", { value: USDC(1) }))
        .to.be.revertedWithCustomError(jar, "SelfSupport");
    });

    it("funded goal left unclaimed past the grace period refunds contributors", async function () {
      const deadline = (await latestTime()) + 7 * DAY;
      await jar.connect(creator).createGoal("Camera", USDC(10), deadline);
      await jar.connect(fan).contribute(0, { value: USDC(10) });
      // Funded: no refund while the creator still has time to withdraw.
      await increaseTime(8 * DAY);
      await expect(jar.connect(fan).claimRefund(0))
        .to.be.revertedWithCustomError(jar, "GoalNotRefundable");
      // Grace over: withdraw window is closed, refunds open instead.
      await increaseTime(91 * DAY);
      await expect(jar.connect(creator).withdrawGoal(0))
        .to.be.revertedWithCustomError(jar, "WithdrawWindowClosed");
      const before = await ethers.provider.getBalance(fan.address);
      const tx = await jar.connect(fan).claimRefund(0);
      const receipt = await tx.wait();
      expect(await ethers.provider.getBalance(fan.address))
        .to.equal(before + USDC(10) - receipt.gasUsed * receipt.gasPrice);
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(0n);
    });

    it("pages creators and lists a creator's goal ids without log scans", async function () {
      await jar.connect(fan).registerCreator("artist_one", "A", "", "Art");
      const page = await jar.getCreators(0, 500); // limit is capped onchain
      expect(page.length).to.equal(2);
      expect(page[0].handle).to.equal("savannakin");
      expect((await jar.getHandles(0, 100000)).length).to.equal(2);
      const deadline = (await latestTime()) + 7 * DAY;
      await jar.connect(creator).createGoal("One", USDC(1), deadline);
      await jar.connect(creator).createGoal("Two", USDC(2), deadline);
      expect(await jar.getCreatorGoalIds("savannakin")).to.deep.equal([0n, 1n]);
      expect(await jar.getCreatorGoalIds("artist_one")).to.deep.equal([]);
    });

    it("escrow balance always covers open goals, across several goals", async function () {
      const deadline = (await latestTime()) + 7 * DAY;
      await jar.connect(creator).createGoal("A", USDC(10), deadline);
      await jar.connect(creator).createGoal("B", USDC(20), deadline);
      await jar.connect(fan).contribute(0, { value: USDC(10) });
      await jar.connect(fan).contribute(1, { value: USDC(7) });
      await jar.connect(fan2).contribute(1, { value: USDC(3) });
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(USDC(20));
      await jar.connect(creator).withdrawGoal(0);
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(USDC(10));
      await jar.connect(creator).cancelGoal(1);
      await jar.connect(fan).claimRefund(1);
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(USDC(3));
      await jar.connect(fan2).claimRefund(1);
      expect(await ethers.provider.getBalance(await jar.getAddress())).to.equal(0n);
    });
  });
});
