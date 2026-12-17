# Jarful — Creator Tip Jar on Arc

Support creators with instant **USDC tips, memberships, and funding goals** — built on
[Arc](https://docs.arc.io), Circle's stablecoin-native Layer-1 where USDC is the gas token.
Fans pay in dollars, creators receive dollars. No volatile token, no confusing conversions.

> **Status:** live on Arc Testnet. Contract:
> [`0x2A353af077dC384aE259AFfb0d6C2879AdB2CDEA`](https://explorer.testnet.arc.io/address/0x2A353af077dC384aE259AFfb0d6C2879AdB2CDEA)
> — the app reads real onchain data from it by default. Mainnet upgrade uses the same code.
> Previous testnet deployment (superseded 2026-12-17, before any creator registered):
> `0x5dDcdc4e65a219605c112CaafEE176084cD7966D`.

## Why Arc?

- **USDC is the native gas token** — one balance pays for everything, amounts read like dollars.
- **Sub-second deterministic finality** — a tip confirms almost instantly.
- **EVM compatible** — standard Solidity, wallets, and tooling.

## Features

- **Creator profiles** — unique handle (`/@yourhandle`), display name, bio, category.
- **Instant tips** — $1 / $5 / $10 or custom amount, with an optional message, sent
  directly to the creator's wallet (non-custodial: the contract never holds tip funds).
- **Membership tiers** — up to 3 tiers per creator (name, price, duration in days);
  fans buy and renew, expiry is tracked onchain.
- **Funding goals** — creators set a USDC target and deadline. Contributions are held
  in escrow by the contract: if the target is reached the creator withdraws; if the
  deadline passes short of the target, every contributor can claim a full refund. A
  funded goal left unclaimed for 90 days after its deadline refunds contributors too,
  so escrow can never lock forever.
- **Supporter wall** — recent tips with messages, read from onchain events.
- **Live activity + platform stats** — latest tips, memberships and goals across
  every creator, plus real totals (creators, tips, USDC tipped) from the contract.
- **Top creators** — ranked by tips received, straight from chain data.
- **Shareable links + QR code** — copy link, share on X or WhatsApp, or print the QR.
- **Creator dashboard** — register with a live handle-availability check, manage tiers
  and goals, move payouts to another wallet, see stats and recent tips.

## Quick start (local)

```bash
npm install
npm test          # smart contract tests (Hardhat)
npm run dev       # frontend at http://localhost:5173 (live testnet data)
```

## Deploy to Arc Testnet

The contract above is already live and the app points at it by default. To deploy
your own copy:

1. Create a dedicated deployer wallet (never reuse a wallet holding real funds).
2. Fund it with testnet USDC from the [Circle Faucet](https://faucet.circle.com)
   (select **Arc Testnet**). USDC pays the gas on Arc.
3. Copy `.env.example` to `.env` and set `PRIVATE_KEY` to the deployer key.
   `.env` is gitignored — never commit it.
4. Deploy:

   ```bash
   npm run deploy:testnet
   ```

5. Put the printed contract address in `.env` as `VITE_TIPJAR_ADDRESS`, restart
   `npm run dev`, connect a wallet, and register the first creator profile.

| Network | Chain ID | RPC | Explorer |
| --- | --- | --- | --- |
| Arc Testnet | `5042002` | `https://rpc.testnet.arc.io` | https://explorer.testnet.arc.io |
| Arc Mainnet | `5042` | `https://rpc.mainnet.arc.io` | https://explorer.arc.io |

## Mainnet upgrade checklist

The same code runs on mainnet — only configuration changes:

- [ ] Independent security review / audit of `contracts/CreatorTipJar.sol`
- [ ] Full test suite green (`npm test`) and a testnet soak period with real usage
- [ ] Set `CONFIRM_MAINNET=true` and run `npm run deploy:mainnet`
      (the deploy script refuses mainnet without this explicit guard)
- [ ] Verify the contract source on the Arc explorer
- [ ] Set `VITE_ARC_NETWORK=mainnet` and the mainnet `VITE_TIPJAR_ADDRESS`
- [ ] Small-value live test (register, $1 tip, membership, goal + refund) before announcing

## Architecture

```
contracts/CreatorTipJar.sol   Profiles, tips, tiers, memberships, escrowed goals
test/                         Hardhat test suite
scripts/deploy.cjs            Guarded deploy script (testnet/mainnet)
src/                          Vite + React + TypeScript + viem frontend
src/lib/config.ts             Arc network config (single source of truth)
```

## Security & trust model

- Tips and membership payments go **directly to the creator** — the contract never
  custodies them, and there is no platform fee and no owner withdrawal function.
- Goal contributions are escrowed with per-contributor accounting, pull-based
  refunds (including the 90-day unclaimed-goal refund), reentrancy protection, and
  checks-effects-interactions ordering. Self-tips and self-funded goals are blocked
  so stats cannot be inflated.
- The contract owner can pause *new* activity in an emergency, but pausing can never
  block refunds or withdrawal of a successfully funded goal, and the owner cannot
  move user funds.
- This code has not been audited yet. Do not use it with significant mainnet funds
  before an independent review. See [SECURITY.md](SECURITY.md).

## Project docs

- [docs/PRESENTATION.md](docs/PRESENTATION.md) — pitch, demo flow and FAQ for presenting Jarful
- [docs/AUDIT.md](docs/AUDIT.md) — website audit findings and fixes
- [SECURITY.md](SECURITY.md) — trust model and safeguards
- [CONTRIBUTING.md](CONTRIBUTING.md) — how to help

## License

MIT — see [LICENSE](LICENSE).
