import { useCallback, useEffect, useState } from "react";
import {
  fetchCreator,
  fetchGoalsFor,
  fetchHandleTaken,
  fetchMyHandle,
  fetchRecentTips,
  fetchTiers,
} from "../lib/data";
import { byteLength, formatUsdc, handleProblem, parseUsdc, shortAddress, timeLeft } from "../lib/format";
import { formatEther, isAddress } from "viem";
import type { CreatorProfile, Goal, Tier, TipEvent } from "../lib/types";
import { useApp } from "../state";

const CATEGORIES = ["Wildlife", "Art", "Music", "Education", "Travel", "Food", "Gaming", "Tech", "Other"];

function RegisterForm({ onDone }: { onDone: () => void }) {
  const { account, sendTx, tx } = useApp();
  const [handle, setHandle] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const problem = handleProblem(handle);
  const handleOk = handle.length > 0 && !problem;
  const [availability, setAvailability] = useState<"unknown" | "checking" | "free" | "taken">("unknown");

  useEffect(() => {
    if (!handleOk) {
      setAvailability("unknown");
      return;
    }
    setAvailability("checking");
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchHandleTaken(handle)
        .then((taken) => { if (!cancelled) setAvailability(taken ? "taken" : "free"); })
        .catch(() => { if (!cancelled) setAvailability("unknown"); });
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [handle, handleOk]);
  const ready =
    handleOk &&
    availability !== "taken" &&
    displayName.trim().length > 0 &&
    byteLength(displayName.trim()) <= 64 &&
    byteLength(bio.trim()) <= 280;

  async function submit() {
    if (!ready) return;
    if (await sendTx("Opening your tip jar", "registerCreator", [handle, displayName.trim(), bio.trim(), category])) {
      onDone();
    }
  }

  return (
    <section className="card" aria-label="Create your creator profile">
      <h2>Open your tip jar</h2>
      <p className="sub">
        One profile per wallet. Your handle becomes your public link, and tips land in the
        wallet you connect with — you can point payouts elsewhere later.
      </p>
      <label className="field">
        Your Jarful username
        <span className="hint">
          This is your Jarful name, not Twitter. Fans will find you at this link.
          3–24 characters: lowercase letters, numbers, underscore.
          {problem
            ? ` ${problem}`
            : availability === "checking"
              ? " Checking availability…"
              : availability === "taken"
                ? " That handle is taken — try another."
                : availability === "free"
                  ? ` @${handle} is available.`
                  : ""}
        </span>
        <input
          type="text"
          value={handle}
          onChange={(e) =>
            // People paste "@name" from socials; just take the name part.
            setHandle(e.target.value.replace(/^@+/, "").toLowerCase().replace(/\s+/g, ""))
          }
          placeholder="savannakin"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={handle !== "" && !handleOk}
        />
        {handle && (
          <span className="hint link-preview">
            Your public link:{" "}
            <strong>
              {window.location.origin}
              {window.location.pathname}#/@{handle}
            </strong>
          </span>
        )}
      </label>
      <label className="field">
        Display name <span className="hint">{byteLength(displayName.trim())}/64 bytes</span>
        <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="SavannaKin Wildlife" />
      </label>
      <label className="field">
        Bio <span className="hint">{byteLength(bio.trim())}/280 bytes — one or two sentences is perfect.</span>
        <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="What do you make, and why will fans love it?" />
      </label>
      <label className="field">
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <button className="btn btn-accent btn-block" onClick={submit} disabled={!ready || tx.status === "pending"}>
        Create my tip jar
      </button>
      {account && (
        <p className="fine-print wallet-note">
          Tips will go directly to this wallet: <strong>{shortAddress(account)}</strong> — the
          one you connected with. You can move payouts to another wallet later.
        </p>
      )}
    </section>
  );
}

function ProfileEditor({ creator, onDone }: { creator: CreatorProfile; onDone: () => void }) {
  const { sendTx, tx } = useApp();
  const [payout, setPayout] = useState("");
  const [confirmPayout, setConfirmPayout] = useState(false);
  const [displayName, setDisplayName] = useState(creator.displayName);
  const [bio, setBio] = useState(creator.bio);
  const [category, setCategory] = useState(creator.category);
  return (
    <section className="card" aria-label="Edit profile">
      <h3>Profile</h3>
      <p className="sub">
        Public page: <a href={`#/@${creator.handle}`}>#/@{creator.handle}</a>
      </p>
      <label className="field">
        Display name <span className="hint">{byteLength(displayName.trim())}/64 bytes</span>
        <input type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
      </label>
      <label className="field">
        Bio <span className="hint">{byteLength(bio.trim())}/280 bytes</span>
        <textarea rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
      </label>
      <label className="field">
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {(CATEGORIES.includes(category) ? CATEGORIES : [category, ...CATEGORIES]).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <button
        className="btn btn-ghost"
        disabled={tx.status === "pending" || !displayName.trim() || byteLength(displayName.trim()) > 64 || byteLength(bio.trim()) > 280}
        onClick={async () => {
          if (await sendTx("Saving profile", "updateProfile", [displayName.trim(), bio.trim(), category])) onDone();
        }}
      >
        Save changes
      </button>
      <div className="payout-box">
        <h4>Payout wallet</h4>
        <p className="sub">
          Tips and memberships go to <strong>{shortAddress(creator.payout)}</strong>. Move them
          to another wallet (for example a cold wallet) any time.
        </p>
        <label className="field">
          New payout address
          <input
            type="text"
            value={payout}
            onChange={(e) => { setPayout(e.target.value.trim()); setConfirmPayout(false); }}
            placeholder="0x…"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={payout !== "" && !isAddress(payout)}
          />
          {payout !== "" && !isAddress(payout) && (
            <span className="hint hint-error">That is not a valid wallet address.</span>
          )}
        </label>
        {isAddress(payout) && payout.toLowerCase() !== creator.payout.toLowerCase() && (
          confirmPayout ? (
            <div className="confirm-row">
              <span>Send future payouts to {shortAddress(payout)}?</span>
              <button
                className="btn btn-accent btn-small"
                disabled={tx.status === "pending"}
                onClick={async () => {
                  if (await sendTx("Updating payout wallet", "setPayoutAddress", [payout])) {
                    setPayout("");
                    setConfirmPayout(false);
                    onDone();
                  }
                }}
              >
                Yes, update
              </button>
              <button className="btn btn-ghost btn-small" onClick={() => setConfirmPayout(false)}>
                Keep current
              </button>
            </div>
          ) : (
            <button className="btn btn-ghost btn-small" onClick={() => setConfirmPayout(true)}>
              Update payout wallet
            </button>
          )
        )}
      </div>
    </section>
  );
}

function TierEditor({ tiers, onDone }: { tiers: Tier[]; onDone: () => void }) {
  const { sendTx, tx } = useApp();
  const [drafts, setDrafts] = useState(() =>
    [0, 1, 2].map((i) => ({
      name: tiers[i]?.name ?? "",
      price: tiers[i]?.price ? formatEther(tiers[i].price) : "",
      days: String(tiers[i]?.durationDays || 30),
      active: tiers[i]?.active ?? false,
    }))
  );
  useEffect(() => {
    setDrafts(
      [0, 1, 2].map((i) => ({
        name: tiers[i]?.name ?? "",
        price: tiers[i]?.price ? formatEther(tiers[i].price) : "",
        days: String(tiers[i]?.durationDays || 30),
        active: tiers[i]?.active ?? false,
      }))
    );
  }, [tiers]);

  async function save(index: number) {
    const d = drafts[index];
    const price = parseUsdc(d.price);
    const days = parseInt(d.days, 10);
    if (!d.name.trim() || !price || !days) return;
    if (await sendTx(`Saving tier ${index + 1}`, "setTier", [index, d.name.trim(), price, days, d.active])) onDone();
  }

  return (
    <section className="card" aria-label="Membership tiers">
      <h3>Membership tiers</h3>
      <p className="sub">Up to three. Fans pay the full price to you, every period.</p>
      {drafts.map((d, i) => (
        <div key={i} style={{ borderTop: i ? "1px solid var(--line)" : "none", paddingTop: i ? 16 : 0, marginTop: i ? 16 : 0 }}>
          <div className="form-grid-2">
            <label className="field">
              Tier {i + 1} name
              <input type="text" value={d.name} placeholder={["Supporter", "Patron", "Inner Circle"][i]}
                onChange={(e) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            </label>
            <label className="field">
              Price (USDC)
              <input type="number" min="0.01" step="0.01" value={d.price} placeholder="5"
                onChange={(e) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
            </label>
          </div>
          <div className="form-grid-2">
            <label className="field">
              Duration (days)
              <input type="number" min="1" max="365" value={d.days}
                onChange={(e) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, days: e.target.value } : x)))} />
            </label>
            <label className="field">
              Visible to fans
              <select value={d.active ? "yes" : "no"}
                onChange={(e) => setDrafts(drafts.map((x, j) => (j === i ? { ...x, active: e.target.value === "yes" } : x)))}>
                <option value="yes">Yes, fans can join</option>
                <option value="no">Hidden for now</option>
              </select>
            </label>
          </div>
          <button
            className="btn btn-ghost btn-small"
            onClick={() => save(i)}
            disabled={
              tx.status === "pending" ||
              !d.name.trim() ||
              byteLength(d.name.trim()) > 48 ||
              !parseUsdc(d.price) ||
              !(parseInt(d.days, 10) >= 1 && parseInt(d.days, 10) <= 365)
            }
          >
            Save tier {i + 1}
          </button>
        </div>
      ))}
    </section>
  );
}

function GoalManager({ goals, onDone }: { goals: Goal[]; onDone: () => void }) {
  const { sendTx, tx } = useApp();
  const [confirmCancel, setConfirmCancel] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("500");
  const [days, setDays] = useState("30");
  const parsedTarget = parseUsdc(target);
  const parsedDays = parseInt(days, 10);

  async function create() {
    if (!title.trim() || !parsedTarget || !parsedDays) return;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + parsedDays * 86400);
    if (await sendTx("Creating your goal", "createGoal", [title.trim(), parsedTarget, deadline])) {
      setTitle("");
      onDone();
    }
  }

  return (
    <section className="card" aria-label="Funding goals">
      <h3>Funding goals</h3>
      <p className="sub">
        Contributions are escrowed by the contract. Reach the target and withdraw; miss it and
        fans refund themselves in full.
      </p>
      {goals.map((goal) => {
        const funded = goal.raised >= goal.target;
        const ended = goal.deadline * 1000 <= Date.now();
        return (
          <div key={goal.id} style={{ border: "1px solid var(--line)", borderRadius: 14, padding: 16, marginBottom: 14 }}>
            <strong>{goal.title}</strong>
            <div className="goal-meta" style={{ marginTop: 6 }}>
              <span>{formatUsdc(goal.raised)} of {formatUsdc(goal.target)}</span>
              <span>{goal.withdrawn ? "Withdrawn" : goal.cancelled ? "Cancelled" : ended ? "Ended" : timeLeft(goal.deadline)}</span>
            </div>
            {!goal.withdrawn && !goal.cancelled && (
              <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                <button className="btn btn-accent btn-small" disabled={!funded || tx.status === "pending"}
                  onClick={async () => { if (await sendTx("Withdrawing goal funds", "withdrawGoal", [BigInt(goal.id)])) onDone(); }}>
                  Withdraw {formatUsdc(goal.raised)}
                </button>
                {confirmCancel === goal.id ? (
                  <>
                    <span className="confirm-text">Cancel and open refunds?</span>
                    <button className="btn btn-accent btn-small" disabled={tx.status === "pending"}
                      onClick={async () => {
                        if (await sendTx("Cancelling goal", "cancelGoal", [BigInt(goal.id)])) {
                          setConfirmCancel(null);
                          onDone();
                        }
                      }}>
                      Yes, cancel
                    </button>
                    <button className="btn btn-ghost btn-small" onClick={() => setConfirmCancel(null)}>
                      Keep goal
                    </button>
                  </>
                ) : (
                  <button className="btn btn-ghost btn-small" disabled={tx.status === "pending"}
                    onClick={() => setConfirmCancel(goal.id)}>
                    Cancel goal
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      <label className="field">
        New goal title
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="A telephoto lens for closer wildlife films" />
      </label>
      <div className="form-grid-2">
        <label className="field">
          Target (USDC)
          <input type="number" min="1" step="1" value={target} onChange={(e) => setTarget(e.target.value)} />
        </label>
        <label className="field">
          Runs for (days)
          <input type="number" min="1" max="180" value={days} onChange={(e) => setDays(e.target.value)} />
        </label>
      </div>
      <button className="btn btn-primary" onClick={create} disabled={!title.trim() || byteLength(title.trim()) > 120 || !parsedTarget || !(parsedDays >= 1 && parsedDays <= 180) || tx.status === "pending"}>
        Create goal
      </button>
    </section>
  );
}

function Stats({ creator, tips }: { creator: CreatorProfile; tips: TipEvent[] }) {
  const recent = tips.slice(0, 7).reverse();
  const max = recent.reduce((m, t) => (t.amount > m ? t.amount : m), 0n);
  return (
    <>
      <div className="stat-tiles">
        <div className="stat-tile"><div className="value">{formatUsdc(creator.totalTipsReceived)}</div><div className="label">Tips received</div></div>
        <div className="stat-tile"><div className="value">{formatUsdc(creator.totalMembershipRevenue)}</div><div className="label">Memberships</div></div>
        <div className="stat-tile"><div className="value">{creator.supporterCount.toString()}</div><div className="label">Supporters</div></div>
        <div className="stat-tile"><div className="value">{creator.tipCount.toString()}</div><div className="label">Total tips</div></div>
      </div>
      <section className="card" aria-label="Recent tips">
        <h3>Recent tips</h3>
        <p className="sub">Your latest support, straight from Arc events.</p>
        {recent.length === 0 ? (
          <p style={{ color: "var(--muted)", margin: 0 }}>No tips yet — share your link and the first one will land here.</p>
        ) : (
          <>
            <div className="bar-chart" aria-hidden="true">
              {recent.map((tip) => (
                <div key={`${tip.txHash}-${tip.logIndex}`} className="bar-col">
                  <div className="bar" style={{ height: `${max ? Math.max(6, Number((tip.amount * 100n) / max)) : 6}%` }} />
                  <div className="bar-label">{formatUsdc(tip.amount)}</div>
                </div>
              ))}
            </div>
            <ul className="supporter-list" style={{ marginTop: 14 }}>
              {tips.slice(0, 8).map((tip) => (
                <li key={`${tip.txHash}-${tip.logIndex}`}>
                  <span className="supporter-amount">{formatUsdc(tip.amount)}</span>
                  <span className="supporter-msg">{tip.message || "Sent a tip"}</span>
                  <span className="supporter-from">{shortAddress(tip.from)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}

export default function Dashboard() {
  const { account, connect } = useApp();
  const [handle, setHandle] = useState<string | null>(null);
  const [creator, setCreator] = useState<CreatorProfile | null>(null);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [tips, setTips] = useState<TipEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    if (!account) return;
    setLoading(true);
    setLoadError(false);
    try {
      const mine = await fetchMyHandle(account);
      setHandle(mine);
      if (mine) {
        const [profile, t, g, recent] = await Promise.allSettled([
          fetchCreator(mine),
          fetchTiers(mine),
          fetchGoalsFor(mine),
          fetchRecentTips(mine),
        ]);
        if (profile.status === "fulfilled") setCreator(profile.value);
        else setLoadError(true);
        if (t.status === "fulfilled") setTiers(t.value);
        if (g.status === "fulfilled") setGoals(g.value);
        if (recent.status === "fulfilled") setTips(recent.value);
      } else {
        setCreator(null);
      }
    } catch {
      // Never show the register form on a network error: the wallet may
      // already own a profile and registering again would just revert.
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    // Wallet switched: drop the previous account's dashboard immediately.
    setHandle(null);
    setCreator(null);
    setTiers([]);
    setGoals([]);
    setTips([]);
  }, [account]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="wrap section">
      <div className="section-head">
        <div>
          <h1 className="page-title">Creator dashboard</h1>
          <p>Your profile, memberships, goals and earnings — all on Arc.</p>
        </div>
        {creator && (
          <a className="btn btn-ghost" href={`#/@${creator.handle}`}>
            View my page ↗
          </a>
        )}
      </div>
      {!account ? (
        <div className="empty-state">
          <h3>Connect your wallet to continue</h3>
          <p>Your wallet is your account here — it receives every tip directly.</p>
          <button className="btn btn-accent" onClick={connect}>
            Connect wallet
          </button>
        </div>
      ) : loadError && !creator ? (
        <div className="empty-state">
          <h3>Could not reach Arc</h3>
          <p>Your dashboard did not load. Your profile and funds are safe onchain — try again.</p>
          <button className="btn btn-accent" onClick={load}>Try again</button>
        </div>
      ) : loading && handle === null ? (
        <div className="skeleton" aria-busy="true" aria-label="Loading your dashboard" />
      ) : !creator ? (
        <div style={{ maxWidth: 640 }}>
          <RegisterForm onDone={load} />
        </div>
      ) : (
        <>
          {creator.tipCount === 0n && (
            <section className="card checklist" aria-label="Getting started">
              <h3>Three steps to your first tip</h3>
              <ol>
                <li>Share your link <a href={`#/@${creator.handle}`}>#/@{creator.handle}</a> in your bio or video description.</li>
                <li>Add a membership tier below so loyal fans can back you monthly.</li>
                <li>Start a funding goal for something specific — fans love a target.</li>
              </ol>
            </section>
          )}
          <Stats creator={creator} tips={tips} />
          <div className="dash-grid">
            <div className="stack">
              <ProfileEditor creator={creator} onDone={load} />
              <TierEditor tiers={tiers} onDone={load} />
            </div>
            <GoalManager goals={goals} onDone={load} />
          </div>
        </>
      )}
    </div>
  );
}
