# Contributing

Thanks for helping make Jarful better. The project is small on purpose: one
contract, one frontend, no backend.

## Getting set up

```bash
npm install
npm test        # contract tests
npm run dev     # frontend with live Arc Testnet data
```

To work against a live contract, deploy to Arc Testnet (see the README) and set
`VITE_TIPJAR_ADDRESS` in your local `.env`. Testnet USDC is free from the
[Circle Faucet](https://faucet.circle.com).

## Ground rules

- **Contract changes need tests.** Every behavior change in
  `contracts/CreatorTipJar.sol` should come with a test that fails without it.
  Money paths (tips, memberships, escrow, refunds) need edge cases, not just the
  happy path.
- **Keep the trust model intact.** No owner fund access, no custody of tips, no
  way for pausing to trap refunds. If a change touches those guarantees, say so
  loudly in the pull request description.
- **Plain language in the UI.** Fans should never need to know what gas, wei, or a
  chain ID is. Amounts are dollars, errors explain what to do next.
- **Real data only.** Everything on screen comes from the contract. If there is
  nothing onchain yet, show an honest empty state — never sample content.
- Run `npm test` and `npm run build` before opening a pull request; CI runs both.

## Commit style

Short, specific, human messages: "fix tip amount parsing for custom values",
"add refund claim button to goal card". One logical change per commit where you
can.
