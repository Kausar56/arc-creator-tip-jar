import { Suspense, lazy, useEffect, useMemo, useState } from "react";

const CreatorPage = lazy(() => import("./components/CreatorPage"));
const Dashboard = lazy(() => import("./components/Dashboard"));
import { CreatorCard, NetworkStatus, TxBanner } from "./components/ui";
import { activeChain, FAUCET_URL, isMainnet, tipJarAddress, explorerAddressUrl, explorerTxUrl } from "./lib/config";
import { fetchActivity, fetchCreators, fetchGoalCount } from "./lib/data";
import { formatUsdc, shortAddress, timeAgo } from "./lib/format";
import type { ActivityItem, CreatorProfile } from "./lib/types";
import { useApp } from "./state";

function useHashRoute(): string {
  const [hash, setHash] = useState(window.location.hash || "#/");
  useEffect(() => {
    const onChange = () => {
      setHash(window.location.hash || "#/");
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash;
}

function Header() {
  const { account, connect, disconnect, walletReady, switchNetwork } = useApp();
  return (
    <header className="site-header">
      <div className="wrap header-row">
        <a className="logo" href="#/" aria-label="Jarful home">
          <span className="logo-mark" aria-hidden="true">J</span>
          <span>
            <span className="logo-name">Jarful</span>
            <span className="logo-sub" style={{ display: "block" }}>Tip jar on Arc</span>
          </span>
        </a>
        <nav className="main-nav" aria-label="Main">
          <a href="#/">Creators</a>
          <a href="#/how">How it works</a>
          <a href="#/dashboard">For creators</a>
        </nav>
        <div className="header-actions">
          <NetworkStatus />
          {account ? (
            <>
              {!walletReady && (
                <button className="btn btn-accent btn-small" onClick={() => switchNetwork().catch(() => {})}>
                  Switch to {activeChain.name}
                </button>
              )}
              <button className="btn btn-ghost btn-small" onClick={disconnect} title="Disconnect wallet">
                {shortAddress(account)}
              </button>
            </>
          ) : (
            <button className="btn btn-accent btn-small" onClick={connect}>
              Connect wallet
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="hero">
      <div className="wrap">
        <span className="hero-eyebrow">Live on Arc {isMainnet ? "Mainnet" : "Testnet"}</span>
        <h1>
          Fans tip in dollars.
          <br />
          <span className="grad">Creators keep every cent.</span>
        </h1>
        <p className="lede">
          Jarful gives every creator one link for USDC tips, memberships and funding goals —
          paid instantly, with no platform cut.
        </p>
        <div className="hero-cta">
          <a className="btn btn-accent" href="#/dashboard">Open your tip jar — free</a>
          <a className="btn btn-ghost" href="#/" onClick={(e) => { e.preventDefault(); document.getElementById("explore")?.scrollIntoView({ behavior: "smooth" }); }}>Browse creators</a>
        </div>
        <div className="hero-points" aria-label="Highlights">
          <span>0% platform fee</span>
          <span>Settles in under a second</span>
          <span>Goal refunds built in</span>
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section className="section" aria-label="How Jarful works">
      <div className="wrap">
        <div className="section-head">
          <h2>How it works</h2>
        </div>
        <div className="grid steps">
          <article className="card step">
            <div className="step-num" aria-hidden="true">1</div>
            <h3>Creator opens a jar</h3>
            <p>Pick a handle. You get a public page, a shareable link and a QR code.</p>
          </article>
          <article className="card step">
            <div className="step-num" aria-hidden="true">2</div>
            <h3>Fan sends dollars</h3>
            <p>$5 means five dollars. Tips, memberships and goals are all priced in USDC.</p>
          </article>
          <article className="card step">
            <div className="step-num" aria-hidden="true">3</div>
            <h3>Money lands instantly</h3>
            <p>Straight to the creator's wallet. No payout threshold, no waiting weeks.</p>
          </article>
        </div>
      </div>
    </section>
  );
}

function Why() {
  return (
    <section className="section" aria-label="Why use Jarful">
      <div className="wrap">
        <div className="section-head">
          <h2>Why people use it</h2>
          <p>Platforms take a cut and pay out slowly. Jarful removes the middleman.</p>
        </div>
        <div className="grid why-grid">
          <article className="card why-card">
            <h3>For creators</h3>
            <ul>
              <li><strong>Keep 100%</strong> of every tip and membership</li>
              <li><strong>Get paid instantly</strong>, anywhere in the world</li>
              <li><strong>One link</strong> for tips, tiers and funding goals</li>
              <li><strong>Own your audience</strong> — supporters are onchain, not locked in</li>
            </ul>
          </article>
          <article className="card why-card">
            <h3>For fans</h3>
            <ul>
              <li><strong>Tip in plain dollars</strong> — no token prices to work out</li>
              <li><strong>Leave a message</strong> on the creator's supporter wall</li>
              <li><strong>Join a membership</strong> and back the work monthly</li>
              <li><strong>Goal refunds</strong> — if a goal misses, you claim it back</li>
            </ul>
          </article>
          <article className="card why-card">
            <h3>Why Arc</h3>
            <ul>
              <li><strong>Fees are paid in USDC</strong> — no second token to buy first</li>
              <li><strong>Sub-second finality</strong> — a tip confirms almost instantly</li>
              <li><strong>Dollar-native</strong> — amounts read like money, not crypto</li>
            </ul>
          </article>
        </div>
      </div>
    </section>
  );
}

function Explore({
  creators,
  loadError,
  onRetry,
}: {
  creators: CreatorProfile[] | null;
  loadError: boolean;
  onRetry: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [sort, setSort] = useState<"tipped" | "newest" | "name">("tipped");

  const categories = useMemo(
    () => ["All", ...Array.from(new Set((creators ?? []).map((c) => c.category)))],
    [creators]
  );
  const visible = [...(creators ?? [])].filter((c) => {
    const matchesCategory = category === "All" || c.category === category;
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      c.displayName.toLowerCase().includes(q) ||
      c.handle.includes(q) ||
      c.bio.toLowerCase().includes(q);
    return matchesCategory && matchesQuery;
  }).sort((a, b) =>
    sort === "name"
      ? a.displayName.localeCompare(b.displayName)
      : sort === "newest"
        ? 0 // registration order is preserved; reversed below
        : a.totalTipsReceived === b.totalTipsReceived
          ? 0
          : a.totalTipsReceived > b.totalTipsReceived
            ? -1
            : 1
  );
  const ordered = sort === "newest" ? [...visible].reverse() : visible;

  return (
    <section className="section" id="explore" aria-label="Explore creators">
      <div className="wrap">
        <div className="section-head">
          <h2>Creators on Jarful</h2>
          <p>Live from Arc — every profile and amount below is real onchain data.</p>
        </div>
        <div className="explore-controls">
          <div className="search-box">
            <input
              type="text"
              placeholder="Search creators…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search creators"
            />
            {query && (
              <button type="button" className="search-clear" aria-label="Clear search" onClick={() => setQuery("")}>
                ×
              </button>
            )}
          </div>
          <label className="sort-box">
            <span className="sr-only">Sort creators</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="tipped">Most tipped</option>
              <option value="newest">Newest first</option>
              <option value="name">Name A–Z</option>
            </select>
          </label>
          <div className="filter-row" role="group" aria-label="Filter by category">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`filter-chip ${category === cat ? "active" : ""}`}
                onClick={() => setCategory(cat)}
                aria-pressed={category === cat}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {creators !== null && !loadError && creators.length > 0 && (
          <p className="result-count" aria-live="polite">
            {ordered.length} of {creators.length} creator{creators.length === 1 ? "" : "s"}
          </p>
        )}
        {creators === null ? (
          <div className="grid grid-creators" aria-busy="true" aria-label="Loading creators">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton" />
            ))}
          </div>
        ) : loadError ? (
          <div className="empty-state">
            <h3>Could not reach Arc</h3>
            <p>The network did not answer. Check your connection and try again.</p>
            <button className="btn btn-accent" onClick={onRetry}>Try again</button>
          </div>
        ) : ordered.length === 0 ? (
          <div className="empty-state">
            <h3>{creators.length === 0 ? "No creators yet" : "Nothing matches that search"}</h3>
            <p>
              {creators.length === 0
                ? "The contract is live and the first spot is open. It takes about a minute."
                : "Try a different name, handle, or category."}
            </p>
            {creators.length === 0 && (
              <a className="btn btn-accent" href="#/dashboard">Be the first creator</a>
            )}
          </div>
        ) : (
          <div className="grid grid-creators">
            {ordered.map((creator) => (
              <CreatorCard key={creator.handle} creator={creator} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function activityText(item: ActivityItem): string {
  const who = shortAddress(item.from);
  const creator = item.displayName ?? "a creator";
  switch (item.kind) {
    case "tip":
      return `${who} tipped ${creator}`;
    case "membership":
      return `${who} joined ${creator}'s membership`;
    case "goal":
      return `${creator} started a funding goal`;
    case "contribution":
      return `${who} backed ${creator}'s goal`;
  }
}

/** Real numbers and recent events, read straight from the contract. */
function LiveSection({ creators, loadError, onRetry }: { creators: CreatorProfile[] | null; loadError: boolean; onRetry: () => void }) {
  const [activity, setActivity] = useState<ActivityItem[] | null>(null);
  const [activityError, setActivityError] = useState(false);
  const [goalCount, setGoalCount] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    fetchGoalCount().then(setGoalCount).catch(() => setGoalCount(null));
  }, [refreshKey]);

  useEffect(() => {
    if (!creators) return;
    setActivityError(false);
    fetchActivity(creators)
      .then(setActivity)
      .catch(() => {
        setActivityError(true);
        setActivity([]);
      });
  }, [creators, refreshKey]);

  const stats = useMemo(() => {
    const list = creators ?? [];
    return {
      creators: list.length,
      tips: list.reduce((n, c) => n + Number(c.tipCount), 0),
      tipped: list.reduce((n, c) => n + c.totalTipsReceived, 0n),
      goals: goalCount,
    };
  }, [creators]);

  const top = useMemo(
    () =>
      [...(creators ?? [])]
        .filter((c) => c.totalTipsReceived > 0n)
        .sort((a, b) => (a.totalTipsReceived === b.totalTipsReceived ? 0 : a.totalTipsReceived > b.totalTipsReceived ? -1 : 1))
        .slice(0, 5),
    [creators]
  );

  return (
    <section className="section" aria-label="Live on Arc">
      <div className="wrap">
        <div className="section-head">
          <h2>Live on Arc</h2>
          <p>Every number here is read from the contract. Nothing is made up.</p>
        </div>

        {loadError ? (
          <div className="empty-state">
            <h3>Could not reach Arc</h3>
            <p>Live numbers are unavailable right now — we would rather show nothing than made-up zeros.</p>
            <button className="btn btn-accent" onClick={onRetry}>Try again</button>
          </div>
        ) : (
        <div className="stat-tiles" aria-busy={creators === null}>
        {creators === null ? (
            [0, 1, 2, 3].map((i) => <div key={i} className="skeleton skeleton-tile" />)
          ) : (
            <>
              <div className="stat-tile">
                <div className="value">{stats.creators}</div>
                <div className="label">Creators</div>
              </div>
              <div className="stat-tile">
                <div className="value">{stats.tips}</div>
                <div className="label">Tips sent</div>
              </div>
              <div className="stat-tile">
                <div className="value">{formatUsdc(stats.tipped)}</div>
                <div className="label">USDC tipped</div>
              </div>
              <div className="stat-tile">
                <div className="value">{stats.goals ?? "—"}</div>
                <div className="label">Funding goals</div>
              </div>
            </>
          )}
        </div>
        )}

        <div className={top.length > 0 ? "live-grid" : undefined}>
          <div className="card">
            <div className="card-head-row">
              <h3>Recent activity</h3>
              <button className="btn btn-ghost btn-small" onClick={() => { setActivity(null); setRefreshKey((k) => k + 1); }}>
                Refresh
              </button>
            </div>
            {activity === null ? (
              <div aria-busy="true" aria-label="Loading activity">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="skeleton skeleton-row" />
                ))}
              </div>
            ) : activityError ? (
              <p className="muted-note">Could not load activity from Arc just now. <button className="link-btn" onClick={() => { setActivity(null); setRefreshKey((k) => k + 1); }}>Retry</button></p>
            ) : activity.length === 0 ? (
              <p className="muted-note">
                Nothing yet. The first tip, membership or goal will show up here the moment it
                happens.
              </p>
            ) : (
              <ul className="activity-list">
                {activity.map((item) => (
                  <li key={`${item.txHash}-${item.logIndex}`}>
                    <span>
                      <strong>{activityText(item)}</strong>
                      {item.note && item.kind !== "goal" ? ` — “${item.note}”` : ""}
                      {item.note && item.kind === "goal" ? `: ${item.note}` : ""}
                      {item.timestamp && (
                        <span className="activity-time"> · {timeAgo(item.timestamp)}</span>
                      )}
                    </span>
                    {item.amount !== null && (
                      <span className="activity-amount">{formatUsdc(item.amount)}</span>
                    )}
                    <a href={explorerTxUrl(item.txHash)} target="_blank" rel="noreferrer">
                      View tx
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {top.length > 0 && (
            <div className="card">
              <h3>Top creators</h3>
              <ul className="activity-list">
                {top.map((creator, i) => (
                  <li key={creator.handle}>
                    <span className="rank-badge">#{i + 1}</span>
                    <span>
                      <a className="top-name" href={`#/@${creator.handle}`}>
                        {creator.displayName}
                      </a>
                      <span className="activity-time"> · @{creator.handle}</span>
                    </span>
                    <span className="activity-amount">{formatUsdc(creator.totalTipsReceived)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Faq() {
  return (
    <section className="section" aria-label="Frequently asked questions">
      <div className="wrap">
        <div className="section-head">
          <h2>Questions</h2>
        </div>
        <div className="faq">
          <details>
            <summary>What does Jarful cost?</summary>
            <p>Nothing. There is no platform fee — creators keep 100%. The only cost is Arc's network fee, paid in USDC and paid in USDC.</p>
          </details>
          <details>
            <summary>Where does my tip go?</summary>
            <p>Directly to the creator's wallet. Tips never sit in a Jarful account, so there is nothing for anyone to hold back or lose.</p>
          </details>
          <details>
            <summary>What if a funding goal misses its target?</summary>
            <p>Contributions are held by the contract, not the creator. If the deadline passes below target, every contributor can claim a full refund.</p>
          </details>
          <details>
            <summary>What do I need to start?</summary>
            <p>A browser wallet and some USDC on Arc{isMainnet ? "" : " Testnet — free from the Circle Faucet while we are on testnet"}. Connect, pick a handle, share your link.</p>
          </details>
        </div>
      </div>
    </section>
  );
}

function Home() {
  const [creators, setCreators] = useState<CreatorProfile[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    fetchCreators()
      .then((list) => { if (!cancelled) setCreators(list); })
      .catch(() => {
        if (!cancelled) {
          setLoadError(true);
          setCreators([]);
        }
      });
    return () => { cancelled = true; };
  }, [reloadKey]);

  const retry = () => {
    setCreators(null);
    setReloadKey((k) => k + 1);
  };

  return (
    <>
      <Hero />
      <HowItWorks />
      <Explore creators={creators} loadError={loadError} onRetry={retry} />
      <LiveSection creators={creators} loadError={loadError} onRetry={retry} />
      <Why />
      <Faq />
    </>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="wrap footer-row">
        <div>
          <strong style={{ color: "var(--ink)" }}>Jarful</strong> — tips, memberships and goals for creators, on Arc.
          <div>
            Contract{" "}
            <a href={explorerAddressUrl(tipJarAddress)} target="_blank" rel="noreferrer">
              {shortAddress(tipJarAddress)}
            </a>{" "}
            on {activeChain.name}.
          </div>
        </div>
        <nav className="footer-links" aria-label="Footer">
          <a href="#/">Creators</a>
          <a href="#/dashboard">For creators</a>
          <a href="https://docs.arc.io" target="_blank" rel="noreferrer">Arc docs</a>
          {!isMainnet && (
            <a href={FAUCET_URL} target="_blank" rel="noreferrer">Testnet faucet</a>
          )}
          <a href={activeChain.blockExplorers.default.url} target="_blank" rel="noreferrer">Arc explorer</a>
        </nav>
      </div>
    </footer>
  );
}

export default function App() {
  const route = useHashRoute();
  const creatorMatch = route.match(/^#\/@([a-zA-Z0-9_]+)$/);

  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <Header />
      <main id="main">
        <Suspense
          fallback={
            <div className="wrap section" aria-busy="true">
              <div className="skeleton" />
            </div>
          }
        >
          {creatorMatch ? (
            <CreatorPage handle={creatorMatch[1].toLowerCase()} />
          ) : route === "#/dashboard" ? (
            <Dashboard />
          ) : route !== "#/" && route !== "#/dashboard" && route !== "#/how" ? (
            <div className="wrap section">
              <div className="empty-state">
                <h3>That page does not exist</h3>
                <p>The link may be mistyped. Creator pages look like #/@handle.</p>
                <a className="btn btn-accent" href="#/">Browse creators</a>
              </div>
            </div>
          ) : route === "#/how" ? (
            <>
              <HowItWorks />
              <Why />
              <Faq />
            </>
          ) : (
            <Home />
          )}
        </Suspense>
      </main>
      <Footer />
      <TxBanner />
    </>
  );
}
