# Presenting Jarful

Notes for introducing the project to the Arc community. Written to be read aloud
or pasted into a Discord post with light edits.

## The pitch (30 seconds)

> Jarful is a tip jar for creators, built on Arc. A creator opens one link —
> fans can tip in USDC, join a membership tier, or back a funding goal with
> built-in refunds if the goal fails. Tips land in the creator's wallet in under
> a second, with zero platform fee. Because Arc uses USDC as its gas token, a
> fan who wants to send five dollars only ever deals in dollars — there is no
> second token to buy, no conversion math, no surprise.

## Why Arc is the right chain for this

- **Dollar-denominated UX.** USDC is the native gas token, so the tip and the
  network fee come from the same balance. "$5" on the button is five dollars,
  end to end. This is the single biggest reason a non-crypto fan can use it.
- **Sub-second deterministic finality.** A tip feels like a payment, not a
  pending transaction. The supporter wall updates right away.
- **EVM compatible.** Standard Solidity, standard wallets, standard tooling —
  the contract is one file with no exotic dependencies.
- **Testnet that behaves like mainnet.** Same code, same UX; moving to mainnet
  is a config change plus a redeploy, which is exactly the path this project
  is on.

## Demo flow (5 minutes)

1. **Home page.** Point at the network pill (Arc Testnet · Live) and the
   plain-language hero. Note the 0% platform fee and refund promise.
2. **Live on Arc.** Platform stats, recent activity and top creators — all read
   from the contract in front of the audience. No backend, no database.
3. **Creator page.** Show the funding goal with its live countdown, membership
   tiers, and supporter wall. Point out the QR code and share buttons (copy
   link, X, WhatsApp) — that is what a creator puts in a bio or description.
4. **Send a tip.** Pick $5, add a message, connect the wallet (it offers to add
   Arc Testnet automatically), confirm. Show the success banner and open the
   transaction on the Arc explorer. The tip appears on the supporter wall.
5. **Creator dashboard.** Register a handle live if time allows, or show an
   existing profile: earnings tiles, recent tips chart, tier editor, goal
   manager with withdraw/cancel.
6. **The refund story.** Explain the escrow: goal contributions are held by the
   contract, creators withdraw only when the target is met, and if a goal fails
   every fan claims a full refund. Nobody has to trust the creator — or us —
   with the money in between.

The contract is live on Arc Testnet at
`0x2A353af077dC384aE259AFfb0d6C2879AdB2CDEA` — open it on the explorer during
the demo and let people verify everything themselves.

## Architecture in one breath

One Solidity contract (`CreatorTipJar`) holds profiles, tips, membership tiers
and escrowed goals. Tips and memberships are non-custodial — forwarded to the
creator in the same transaction. The frontend is React + viem with no backend;
it reads creators, goals and tip events straight from Arc. Network config lives
in one file, so testnet and mainnet differ only by environment variables.

## Security talking points

- 26 Hardhat tests, including a reentrancy attacker contract that tries to
  double-claim refunds and withdrawals — and fails. Self-tips, reserved-handle
  impersonation and unclaimed-goal refunds are covered too.
- The owner can pause new activity in an emergency but can never touch user
  funds or block refunds. There is no owner withdrawal function at all.
- No upgradeable proxy: the deployed rules are the final rules.
- Not audited yet — that is on the roadmap before mainnet money, and the README
  says so openly.

## Roadmap

1. **Now:** live on Arc Testnet. Register the first real creators, gather
   feedback from fans sending testnet tips.
2. **Next:** creator profile images, email-free notifications via event
   indexing, embeddable tip button for blogs and streams.
3. **Before mainnet:** independent security review, contract verification on
   the explorer, small-value live tests, multisig for the owner key.
4. **Mainnet:** same code, `VITE_ARC_NETWORK=mainnet`, new contract address.

## FAQ

**Why not just use a normal payment app?**
Fees, payout thresholds, frozen accounts, and borders. A creator in Dhaka and a
fan in Ohio settle in under a second here, and the creator keeps 100%.

**What does the fan need?**
A wallet and some USDC. On testnet it is free from the Circle Faucet; the site
links to it and adds the Arc network to the wallet automatically.

**What if a funding goal fails?**
Every contributor claims a full refund from the contract. The creator never
touches escrowed money unless the target is reached — and even then, if they
never withdraw within 90 days after the deadline, contributors refund instead.

**Is there a token?**
No. USDC is the money and the gas. That is the point.

**Can the platform take a cut later?**
The contract has no fee mechanism and no upgrade path. A future version would
be a new deployment that creators choose to move to.
