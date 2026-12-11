import { Suspense, lazy, useEffect, useMemo, useState } from "react";

const CreatorPage = lazy(() => import("./components/CreatorPage"));
const Dashboard = lazy(() => import("./components/Dashboard"));
import { CreatorCard, NetworkStatus, PreviewNotice, TxBanner } from "./components/ui";
import { activeChain, FAUCET_URL, isDeployed, isMainnet } from "./lib/config";
import { fetchCreators, previewCreators } from "./lib/data";
import { shortAddress } from "./lib/format";
import type { CreatorProfile } from "./lib/types";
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
          <span className="logo-mark" aria-hidden="true">
            J
          </span>
          <span>
            <span className="logo-name">Jarful</span>
            <span className="logo-sub" style={{ display: "block" }}>
              Creator tip jar on Arc
            </span>
          </span>
        </a>
        <nav className="main-nav" aria-label="Main">
          <a href="#/">Explore</a>
          <a href="#/how">How it works</a>
          <a href="#/dashboard">For creators</a>
        </nav>
        <div className="header-actions">
          <NetworkStatus />
          {account ? (
            <>
              {!walletReady && (
                <button className="btn btn-amber btn-small" onClick={() => switchNetwork().catch(() => {})}>
                  Switch to {activeChain.name}
                </button>
              )}
              <button className="btn btn-ghost btn-small" onClick={disconnect} title="Disconnect wallet">
                {shortAddress(account)}
              </button>
            </>
          ) : (
            <button className="btn btn-primary btn-small" onClick={connect}>
              Connect wallet
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

function Explore() {
  const [creators, setCreators] = useState<CreatorProfile[] | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    if (!isDeployed) {
      setCreators(previewCreators);
      return;
    }
    fetchCreators()
      .then(setCreators)
      .catch(() => {
        setLoadError(true);
        setCreators([]);
      });
  }, []);

  const categories = useMemo(
    () => ["All", ...Array.from(new Set((creators ?? []).map((c) => c.category)))],
    [creators]
  );
  const visible = (creators ?? []).filter((c) => {
    const matchesCategory = category === "All" || c.category === category;
    const q = query.trim().toLowerCase();
    const matchesQuery =
      !q ||
      c.displayName.toLowerCase().includes(q) ||
      c.handle.includes(q) ||
      c.bio.toLowerCase().includes(q);
    return matchesCategory && matchesQuery;
  });

  return (
    <section className="section" id="explore" aria-label="Explore creators">
      <div className="wrap">
        <div className="section-head">
          <div>
            <h2>Creators worth supporting</h2>
            <p>
              {isDeployed
                ? "Every profile and amount below is read live from the Arc network."
                : "A preview of how creator pages will look once the contract is live on Arc Testnet."}
            </p>
          </div>
        </div>
        <div className="explore-controls">
          <div className="search-box">
            <input
              type="text"
              placeholder="Search creators, handles, topics…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search creators"
            />
          </div>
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

        {creators === null ? (
          <div className="grid grid-creators" aria-busy="true" aria-label="Loading creators">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton" />
            ))}
          </div>
        ) : loadError ? (
          <div className="empty-state">
            <h3>Could not reach Arc</h3>
            <p>The network did not answer. Check your connection and refresh the page.</p>
          </div>
        ) : visible.length === 0 ? (
          <div className="empty-state">
            <h3>{creators.length === 0 ? "No creators yet" : "Nothing matches that search"}</h3>
            <p>
              {creators.length === 0
                ? "Be the first to open a tip jar — it takes about a minute."
                : "Try a different name, handle, or category."}
            </p>
            {creators.length === 0 && (
              <a className="btn btn-amber" href="#/dashboard">
                Create your tip jar
              </a>
            )}
          </div>
        ) : (
          <div className="grid grid-creators">
            {visible.map((creator) => (
              <CreatorCard key={creator.handle} creator={creator} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section className="section" aria-label="How Jarful works">
      <div className="wrap">
        <div className="section-head">
          <div>
            <h2>Simple for fans, fair for creators</h2>
            <p>No platform cut, no payout thresholds, no waiting weeks to get paid.</p>
          </div>
        </div>
        <div className="grid steps">
          <article className="card step">
            <div className="step-num" aria-hidden="true">1</div>
            <h3>Creator opens a jar</h3>
            <p>
              Pick a handle, add a short bio, set membership tiers or a funding goal. The page
              link and QR code are ready to share anywhere.
            </p>
          </article>
          <article className="card step">
            <div className="step-num" aria-hidden="true">2</div>
            <h3>Fan sends dollars</h3>
            <p>
              Tips are in USDC, so $5 means five dollars. On Arc, USDC also pays the tiny network
              fee — there is no second token to buy first.
            </p>
          </article>
          <article className="card step">
            <div className="step-num" aria-hidden="true">3</div>
            <h3>Money lands instantly</h3>
            <p>
              Arc confirms in under a second and tips go straight to the creator's wallet. Goal
              contributions stay protected until the target is met — or refunded in full.
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}

function Home() {
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <span className="hero-eyebrow">Built on Arc · USDC-native</span>
          <h1>
            Small dollars, <em>straight to</em> the people you love watching.
          </h1>
          <p className="lede">
            Jarful is a tip jar, membership page, and funding goal in one link. Fans support
            creators in plain USDC dollars — creators keep every cent, instantly.
          </p>
          <div className="hero-cta">
            <a className="btn btn-amber" href="#/dashboard">
              Open your tip jar
            </a>
            <a className="btn btn-ghost" href="#explore">
              Explore creators
            </a>
          </div>
          <div className="hero-points" aria-label="Highlights">
            <span>0% platform fee</span>
            <span>Instant settlement</span>
            <span>Refunds if a goal fails</span>
            <span>{isMainnet ? "Live on Arc Mainnet" : "Live on Arc Testnet soon"}</span>
          </div>
          <div style={{ marginTop: 26 }}>
            <PreviewNotice />
          </div>
        </div>
      </section>
      <Explore />
      <HowItWorks />
    </>
  );
}

function Footer() {
  return (
    <footer className="site-footer">
      <div className="wrap footer-row">
        <div>
          <strong style={{ color: "var(--ink)" }}>Jarful</strong> — a creator tip jar on Arc.
          <div>
            {isDeployed
              ? `Reading live data from ${activeChain.name}.`
              : "Preview build — contract deployment to Arc Testnet is next."}
          </div>
        </div>
        <nav className="footer-links" aria-label="Footer">
          <a href="#/">Explore</a>
          <a href="#/dashboard">For creators</a>
          <a href="https://docs.arc.io" target="_blank" rel="noreferrer">
            Arc docs
          </a>
          {!isMainnet && (
            <a href={FAUCET_URL} target="_blank" rel="noreferrer">
              Testnet faucet
            </a>
          )}
          <a href={activeChain.blockExplorers.default.url} target="_blank" rel="noreferrer">
            Arc explorer
          </a>
        </nav>
      </div>
    </footer>
  );
}

export default function App() {
  const route = useHashRoute();
  const creatorMatch = route.match(/^#\/@([a-z0-9_]+)$/);

  return (
    <>
      <Header />
      <main>
        <Suspense
          fallback={
            <div className="wrap section" aria-busy="true">
              <div className="skeleton" />
            </div>
          }
        >
          {creatorMatch ? (
            <CreatorPage handle={creatorMatch[1]} />
          ) : route === "#/dashboard" ? (
            <Dashboard />
          ) : route === "#/how" ? (
            <HowItWorks />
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
