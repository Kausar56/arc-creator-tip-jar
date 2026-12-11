# Website audit

Self-audit of the production build before the testnet deploy. Method: production
build served locally (`vite preview`), HTTP checks of the page and every asset,
external-link checks, contrast calculations for the palette, code review for
accessibility and injection sinks, and bundle analysis. A visual pass on real
devices still needs doing once the site is hosted — that is called out honestly
below rather than claimed here.

## What was checked

| Area | Result |
| --- | --- |
| Production build | Passes (`tsc` + Vite). Home, JS and CSS assets all serve 200. |
| Contract tests | 19 passing, including reentrancy and refund paths. |
| Arc Testnet RPC | Live check: `eth_chainId` returns `0x4cef52` (5042002), matching the app config. |
| External links | docs.arc.io, faucet.circle.com, explorer.testnet.arc.io all return 200. |
| Meta / SEO | Title, description, OpenGraph and Twitter card tags present; theme color and favicon set. No `og:image` yet — add a real 1200×630 share image before promoting the link. |
| Accessibility | Labelled inputs, `aria-pressed` amount/filter buttons, progressbar roles, live region for transaction status, visible focus rings, `prefers-reduced-motion` support, alt text on the QR code. |
| Contrast | Palette ratios computed; two fixes applied (below). Body text 9.5:1, secondary text ~5:1, button text 5:1. |
| Injection safety | No `dangerouslySetInnerHTML`/`innerHTML`/`eval` anywhere; onchain strings render as text. CSP restricts scripts to this origin and connections to Arc RPCs. |
| Responsive | Layout breakpoints at 900px (single column creator/dashboard) and 560px (stacked amounts/forms, condensed header). Reviewed in CSS; needs a real-device visual pass after hosting. |
| Performance | Initial JS ~176 KB gzip (viem is most of it); creator page and dashboard are lazy-loaded chunks (~13 KB and ~4 KB gzip). CSS ~4 KB gzip. No webfonts, no images on the home page. |
| Dependency audit | `npm audit` is blocked by the build environment's registry policy, so it could not run here. Run it in CI or locally before mainnet. Dependencies are few and mainstream: react, viem, qrcode. |

## Fixes applied during the audit

- Secondary text color darkened (`#78716c` → `#6f6a64`): contrast on the paper
  background improved from 4.45:1 to 4.97:1.
- Amber button gradient darkened so white label text clears 5:1 instead of 3.2:1.
- Route-level code splitting (creator page, dashboard) and vendor chunks for
  React/viem, so the home page does not pay for QR generation or dashboard code.

## Still to do

- Host the site and do a visual pass on a real phone and tablet (tap targets,
  header wrap, goal card spacing).
- Add an `og:image` share card.
- Run `npm audit` and a Lighthouse pass against the hosted URL; record scores here.
- Re-audit after the testnet deploy with a real contract address: supporter wall
  event queries against the public RPC are the main unknown (the code already
  falls back to a recent-block window if the RPC caps log ranges).
