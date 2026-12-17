# Website audit

Self-audit of the contract and production build. Latest pass: 2026-12-17 —
full contract security review, frontend logic audit and a UX pass, ending in a
hardened contract redeployed to Arc Testnet while `creatorCount` was still 0,
so no state needed migrating. Method: code review of every contract function
and frontend flow, test suite, typecheck, production build, and live RPC
checks against the deployed contract. A visual pass on real devices still
needs the hosted site — called out below rather than claimed here.

## Contract findings (fixed in the redeploy)

| Severity | Finding | Fix |
| --- | --- | --- |
| High | A funded goal whose creator never withdrew (lost key, abandoned project) locked escrow forever. | 90-day withdraw grace after the deadline; after that the withdraw window closes and contributors refund instead. Tested end to end. |
| Medium | One-step ownership transfer: a typo could hand the pause switch to a dead address. | Two-step propose/accept, with cancel. |
| Medium | Creators could tip/join/fund themselves, inflating stats, supporter counts and top-creator rankings for the cost of gas, or fake a funded goal. | `SelfSupport` revert on tip, membership and own-goal contribution. |
| Medium | Handles like `admin`, `official`, `jarful` were registerable (impersonation), as were digit/underscore-first handles. | Reserved-name list; handles must start with a letter. |
| Low | Events indexed the handle string, so logs only carried its hash; indexers and the app had to reverse-map known handles. Goal lookup depended on log scans that age out (~200k blocks ≈ a day on Arc). | Events carry plain handle + indexed `handleKey`; contract indexes goal ids per creator and pages full profiles (`getCreators`), so reads no longer depend on log history. |
| Low | Payout wallet was fixed at registration; a creator could not move to a cold wallet. | `setPayoutAddress` (profile owner only, zero/contract address rejected, event emitted), with a confirm step in the dashboard. |
| Low | Blank (whitespace-only) names/categories/titles passed validation; profile errors reused `InvalidHandle`; `getHandles` limit was unbounded. | Blank checks, dedicated `InvalidProfile`/`InvalidGoalTitle` errors, page-size caps. |
| Info | Force-sent funds (e.g. `selfdestruct`) would be stuck: there is no sweep. | Kept by design — a sweep is a drain risk. Documented in SECURITY.md. Normal transfers already revert. |

Pause semantics were re-checked: pause blocks registrations, tips,
memberships, new goals and contributions, and can never block refunds,
cancels or funded withdrawals. Reentrancy guard + checks-effects-interactions
held up under the attacker-contract tests. Escrow accounting invariant
(contract balance covers open goals) is now tested across several goals.
Solidity version is pinned exactly (0.8.24) for reproducible deployments,
and the deploy script verifies the RPC chain id and reads back
owner/paused/creatorCount before calling a deploy done.

## Frontend findings (fixed)

| Severity | Finding | Fix |
| --- | --- | --- |
| High | Mainnet without an explicit address silently fell back to the **testnet** contract address; an invalid env address was accepted as-is. | Config fails closed: invalid/missing address shows "not configured", never points at the wrong contract. |
| Medium | String limits counted characters in the UI but bytes onchain — a 280-character Bangla/emoji tip message or bio would revert with a cryptic error. Messages were also silently sliced. | Byte-length counters and validation everywhere; no silent slicing. |
| Medium | Dashboard showed the register form on RPC failure, even for wallets that already own a profile. Creator page blanked entirely if one secondary read failed. Live stats showed made-up zeros on load error. | Explicit error states with retry; partial-failure tolerant loads; no fake zeros. |
| Medium | Only one goal per creator was shown, so older refundable goals were unreachable from the UI; goal fetch scanned only the newest 100 goals globally. | All goals listed (active/refundable first), fetched via the contract's per-creator goal index. |
| Medium | "Browse creators" hero link broke hash routing; uppercase handles in URLs fell through to home; unknown routes silently rendered home. | Smooth-scroll CTA, case-insensitive handle route, honest not-found page. |
| Medium | Supporters stat summed per-creator counts, double-counting people who support several creators. | Replaced with funding-goal count read from the contract. |
| Low | Wallet flow needed two clicks (connect, then re-click), double-clicks could stack prompts, receipt waits could hang forever, contract reverts showed raw errors. | Connect-and-continue in one click, in-flight guard, simulate-before-sign with plain-language errors for every custom error, 120s receipt timeout, silent session restore, listener cleanup, best-effort permission revoke on disconnect. |
| Low | Amount parsing rejected `.5`, `5.`, `1,000`; money formatting went through floats; tier prices round-tripped through `Number`. | Tolerant parser, exact string-based formatting, `formatEther` for tier prices. |
| Low | Registration confusion: typing `@name` errored, and it was unclear whose wallet receives tips. | Leading `@` auto-stripped, live public-link preview, handle availability check, "tips will go to this wallet" line, helper text says Jarful username, not Twitter. |
| Low | Fee copy claimed "a fraction of a cent" — unverified, and Arc gas spiked to ~629 gwei during the redeploy (2.37 testnet USDC for deployment). | Copy now just says the fee is paid in USDC. |

## UX pass

Purpose still reads in five seconds (hero → how it works → creators → live
data → why → FAQ; live zeros no longer lead the page). Mobile creator pages
put the tip card first; the tip column is sticky on desktop. Sort/search/
category polish with result counts, native share sheet where available,
goal "fill the remaining" helper, membership days-left, dashboard
getting-started checklist, inline confirmations for payout change and goal
cancel, skip link, 44px-class tap targets, 16px inputs (no iOS focus zoom),
small-screen grid overflow fixes, long-name wrapping. Arc dark navy +
blue/cyan identity kept; no demo content anywhere; copy cut where it repeated.

## Verification

| Area | Result |
| --- | --- |
| Contract tests | 26 passing (was 19), including grace refunds, two-step ownership, self-support, reserved handles, payout moves, escrow invariant. |
| Typecheck + build | Clean. Initial JS ~245 KB (~76 KB gzip) + viem ~315 KB (~101 KB gzip); creator/dashboard lazy. CSS ~17 KB (~4.5 KB gzip). No webfonts. |
| Live contract | Chain 5042002; bytecode (17,007 bytes) at `0x2A353af077dC384aE259AFfb0d6C2879AdB2CDEA`, deploy block 77827859; owner/paused/creatorCount/goalCount/`WITHDRAW_GRACE` read back correct; `getCreators` page read works. Previous deployment `0x5dDcdc4e65a219605c112CaafEE176084cD7966D` kept in `deployments/arc-testnet.json` history. |
| Event queries | 4k-block windows verified against live RPC; batches reduced to 3 to be gentler on the public endpoint. Activity history still covers ~200k blocks (~a day-plus); older events age out of the feed — an indexer is the fix if volume grows. |
| Injection safety | No raw-HTML sinks; onchain strings render as text; share URLs `encodeURIComponent`-built; external links `rel="noreferrer"`; CSP restricts scripts/connections. |
| Accessibility | Labels, `aria-invalid` on bad amounts/handles, pressed states, progressbar roles, live tx region, skip link, focus rings, reduced motion, QR alt text. Contrast from the previous pass unchanged (body 16.7:1, muted 7.0:1, accent button 4.9:1). |

## Still to do

- Visual pass on a real phone/tablet against the hosted site, then confirm
  the homepage purpose reads clearly to a first-time visitor.
- Add an `og:image` share card (1200×630) — prepared separately, awaiting
  the owner's go-ahead to add it to the repo.
- Run `npm audit` + Lighthouse where the registry allows; record scores here.
- Verify contract source on the Arc explorer; independent security review
  before any mainnet funds.
- Re-check activity/supporter behaviour once real creators and tips exist
  (today both correctly show empty states, creatorCount is 0).
