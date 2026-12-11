import { Suspense, lazy, useEffect, useMemo, useState } from "react";

const CreatorPage = lazy(() => import("./components/CreatorPage"));
const Dashboard = lazy(() => import("./components/Dashboard"));
import { CreatorCard, NetworkStatus, TxBanner } from "./components/ui";
import { activeChain, FAUCET_URL, isMainnet, tipJarAddress, explorerAddressUrl } from "./lib/config";
import { fetchCreators } from "./lib/data";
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
          <a className="btn btn-accent" href="#/dashboard">Open your tip jar</a>
          <a className="btn btn-ghost" href="#explore">Browse creators</a>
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

function Explore() {
  const [creators, setCreators] = useState<CreatorProfile[] | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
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
            <p>The network did not answer. Check your connection and refresh.</p>
          </div>
        ) : visible.length === 0 ? (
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
            {visible.map((creator) => (
              <CreatorCard key={creator.handle} creator={creator} />
            ))}
          </div>
        )}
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
            <p>Nothing. There is no platform fee — creators keep 100%. The only cost is Arc's network fee, paid in USDC and typically a fraction of a cent.</p>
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
  return (
    <>
      <Hero />
      <HowItWorks />
      <Why />
      <Explore />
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
