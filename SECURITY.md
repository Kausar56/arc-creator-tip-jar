# Security

Jarful moves real money for creators and fans, so the contract is designed so that
as little as possible has to be trusted.

## Trust model

- **Tips and membership payments are non-custodial.** They are forwarded to the
  creator's wallet inside the same transaction. The contract never holds them,
  there is no platform fee, and there is no owner withdrawal function.
- **Goal contributions are escrowed** with per-contributor accounting. A goal that
  reaches its target can be withdrawn only by its creator — but not forever: if the
  creator has not withdrawn within 90 days after the deadline, the withdraw window
  closes and contributors can refund instead, so escrow can never sit locked behind
  a lost key. A goal that misses its target by the deadline, or is cancelled by its
  creator, refunds every contributor in full. Refunds are pull-based: each
  contributor claims their own money, so one broken wallet can never block everyone
  else.
- **The owner key can only pause new activity** (registrations, tips, memberships,
  new goals and contributions) in an emergency. Pausing can never block refunds or
  withdrawal of a successfully funded goal, and the owner cannot move user funds.
  The owner key should still be treated as sensitive and, for mainnet, held in a
  hardware wallet or multisig.

## Contract safeguards

- Reentrancy guard on every function that sends value, with
  checks-effects-interactions ordering throughout. A dedicated attacker contract in
  `contracts/test/` proves re-entry fails during refunds and withdrawals.
- Strict input validation: handle format and uniqueness (must start with a letter;
  platform names like `admin`/`official`/`jarful` are reserved against
  impersonation), message and bio byte-length caps, exact membership payment, goal
  target/deadline bounds (max 180 days).
- Self-support is blocked: a creator cannot tip, join or fund their own jar, so
  stats and rankings cannot be inflated for the cost of gas.
- Ownership moves in two steps (propose, then accept), so a typo cannot hand the
  pause switch to a dead address. Creators can move future payouts to a new wallet
  (for example a cold wallet) with `setPayoutAddress`; only the profile owner can.
- Plain transfers to the contract revert, so funds cannot be trapped by accident.
- Custom errors instead of string reverts, keeping failure modes explicit.
- No upgradeability proxy: the deployed bytecode is the final rules. A future
  version means a new deployment and an explicit migration, never a silent change.

## Frontend safeguards

- All onchain strings (names, bios, tip messages) are rendered as text by React;
  there are no raw-HTML sinks in the codebase, so a malicious tip message cannot
  inject markup into a creator page.
- A Content-Security-Policy limits scripts to this origin and network calls to the
  Arc RPC endpoints.
- Transaction buttons state the exact dollar amount and recipient before the wallet
  prompt opens. Every write is simulated first, so a call that would revert fails
  with a plain-language reason instead of costing a wallet prompt or gas. Success
  banners link to the Arc explorer so users can verify independently. Always check
  the amount and network in your wallet before signing.
- Config fails closed: an invalid contract address in the environment, or mainnet
  without an explicit address, shows "not configured" instead of silently pointing
  at the testnet contract.
- No secrets in the frontend. The only key the project ever needs is the deployer's,
  kept in a local, gitignored `.env` and used by the deploy script only.

## Known limitations

- The contract has **not been independently audited yet**. Testnet first is
  deliberate: do not put significant mainnet funds through it before a review.
- Handle registration is first-come, first-served; there is no trademark or
  impersonation process in v1. Fans should confirm a handle from the creator's own
  channels before tipping.
- If a creator's payout address is a contract that rejects native transfers, tips
  to them will revert (funds stay with the fan) until they move payouts to a normal
  wallet.
- Funds force-sent to the contract (for example via `selfdestruct`) cannot be
  recovered, by design: there is no owner sweep function, because a sweep would be
  a drain waiting to be abused. Normal transfers revert, so this needs deliberate
  effort to trigger.
- Tip messages are public and permanent onchain. The UI says so where it matters;
  do not put private information in a message.

## Reporting a vulnerability

Please open a private security advisory on GitHub (Security tab) rather than a
public issue, with steps to reproduce. Reports about the escrow accounting or
access control get priority.
