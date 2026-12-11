# Website audit

Self-audit of the production build. Latest pass: after the Arc-colour redesign
and the live activity/stats features, with the contract live on Arc Testnet.
Method: production build, contract test suite, live RPC checks against the
deployed contract, contrast calculations, and code review for accessibility
and injection sinks. A visual pass on real devices still needs the hosted
site — called out honestly below rather than claimed here.

## What was checked

| Area | Result |
| --- | --- |
| Production build | Passes (`tsc` + Vite). Typecheck clean. |
| Contract tests | 19 passing, including reentrancy, refund and pause paths. |
| Live contract | `eth_chainId` returns 5042002; bytecode present at `0x5dDcdc4e65a219605c112CaafEE176084cD7966D`; `creatorCount`/`goalCount` read back fine. |
| Event queries | Found a real issue: Arc's public RPC rejects `eth_getLogs` ranges over ~5k blocks. The app now scans backwards in 4k-block windows (parallel batches, early stop), verified against the live RPC. |
| Data honesty | No sample/demo content anywhere. Stats, activity, top creators and supporter walls are contract reads/events only, with honest empty states. |
| Contrast | Body text 16.7:1, secondary 11.6:1, muted 7.0:1, cyan links 10.0:1, accent button text 4.9:1 on the blue end of the gradient. Placeholder and avatar-initial colours were darkened/lightened this pass to clear 4.5:1. |
| Accessibility | Labelled inputs, `aria-pressed` amount/filter buttons, progressbar roles, live region for transaction status, skeleton loading states, visible focus rings, `prefers-reduced-motion`, alt text on the QR code. |
| Injection safety | No `dangerouslySetInnerHTML`/`innerHTML`/`eval`. Onchain strings (bios, tip messages, goal titles) render as text. Share URLs are built with `encodeURIComponent`; external links use `rel="noreferrer"`. CSP restricts scripts to this origin and connections to Arc RPCs. |
| Responsive | Breakpoints at 900px (single-column creator/dashboard/live grid) and 560px (stacked amounts/forms, condensed header). Reviewed in CSS; needs a real-device visual pass on the hosted site. |
| Performance | Initial JS ~186 KB gzip (viem is most of it); creator page (~13.5 KB) and dashboard (~3.4 KB) are lazy chunks. CSS ~4 KB gzip. No webfonts. |
| Meta / SEO | Title, description, OpenGraph/Twitter tags, theme colour, favicon. No `og:image` yet — add a 1200×630 share image before promoting the link. |
| Dependency audit | `npm audit` is blocked by the build environment's registry policy. Run it in CI or locally before mainnet. Runtime deps stay minimal: react, viem, qrcode. |

## Still to do

- Visual pass on a real phone/tablet against the hosted site (tap targets,
  header wrap, activity list wrapping).
- Add an `og:image` share card.
- Run `npm audit` + Lighthouse on the hosted URL; record scores here.
- Re-check activity/supporter-wall behaviour once real creators and tips exist
  (today both correctly show empty states).
