import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { FAUCET_URL, isMainnet } from "../lib/config";
import {
  fetchContribution,
  fetchCreator,
  fetchGoalsFor,
  fetchMembership,
  fetchRecentTips,
  fetchTiers,
} from "../lib/data";
import { countdown, formatUsdc, parseUsdc, shortAddress } from "../lib/format";
import type { CreatorProfile, Goal, Tier, TipEvent } from "../lib/types";
import { useApp } from "../state";
import { Avatar } from "./ui";

const PRESETS = ["1", "5", "10"];

function TipWidget({ creator, onDone }: { creator: CreatorProfile; onDone: () => void }) {
  const { account, connect, sendTx, tx } = useApp();
  const [amount, setAmount] = useState("5");
  const [custom, setCustom] = useState("");
  const [message, setMessage] = useState("");
  const effective = custom.trim() ? custom : amount;
  const parsed = parseUsdc(effective);
  const busy = tx.status === "pending";

  async function submit() {
    if (!account) return connect();
    if (!parsed) return;
    const ok = await sendTx(
      `Sending ${formatUsdc(parsed)} to ${creator.displayName}`,
      "tip",
      [creator.handle, message.trim().slice(0, 280)],
      parsed
    );
    if (ok) {
      setMessage("");
      setCustom("");
      onDone();
    }
  }

  return (
    <section className="card" aria-label={`Tip ${creator.displayName}`}>
      <h2>Send a tip</h2>
      <p className="sub">
        Goes straight to {creator.displayName}'s wallet in USDC — no platform cut, no waiting.
      </p>
      <div className="amount-row" role="group" aria-label="Tip amount">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            className={`amount-btn ${!custom && amount === p ? "active" : ""}`}
            onClick={() => {
              setAmount(p);
              setCustom("");
            }}
            aria-pressed={!custom && amount === p}
          >
            ${p}
          </button>
        ))}
        <button
          type="button"
          className={`amount-btn ${custom ? "active" : ""}`}
          onClick={() => setCustom(custom || "20")}
          aria-pressed={Boolean(custom)}
        >
          Custom
        </button>
      </div>
      {custom !== "" && (
        <label className="field">
          Custom amount (USDC)
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            inputMode="decimal"
          />
        </label>
      )}
      <label className="field">
        Message <span className="hint">Optional, shown on the supporter wall. {message.length}/280</span>
        <textarea
          rows={2}
          maxLength={280}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Keep up the great work!"
        />
      </label>
      <button className="btn btn-accent btn-block" onClick={submit} disabled={busy || (Boolean(account) && !parsed)}>
        {!account
          ? "Connect wallet to tip"
          : parsed
            ? `Tip ${formatUsdc(parsed)}`
            : "Enter an amount"}
      </button>
      <p className="fine-print">
        On Arc, USDC also pays the tiny network fee, so the amount you pick is the amount in
        dollars — nothing else to buy first.
        {!isMainnet && (
          <>
            {" "}
            Testing? Get free testnet USDC from the{" "}
            <a href={FAUCET_URL} target="_blank" rel="noreferrer">
              Circle Faucet
            </a>
            .
          </>
        )}
      </p>
    </section>
  );
}

function Tiers({
  creator,
  tiers,
  memberUntil,
  onDone,
}: {
  creator: CreatorProfile;
  tiers: Tier[];
  memberUntil: number;
  onDone: () => void;
}) {
  const { account, connect, sendTx, tx } = useApp();
  const active = tiers.map((t, i) => ({ ...t, index: i })).filter((t) => t.active);
  if (active.length === 0) return null;
  const isMember = memberUntil * 1000 > Date.now();

  async function buy(index: number, tier: Tier) {
    if (!account) return connect();
    const ok = await sendTx(
      `${isMember ? "Renewing" : "Joining"} ${tier.name}`,
      "buyMembership",
      [creator.handle, index],
      tier.price
    );
    if (ok) onDone();
  }

  return (
    <section className="card" aria-label="Membership tiers">
      <h2>Membership</h2>
      <p className="sub">
        Support {creator.displayName} every month.{" "}
        {isMember && (
          <span className="member-badge">
            You're a member until {new Date(memberUntil * 1000).toLocaleDateString()}
          </span>
        )}
      </p>
      <div className="tier-grid">
        {active.map((tier, i) => (
          <div key={tier.index} className={`tier-card ${i === 1 ? "featured" : ""}`}>
            <div className="tier-name">{tier.name}</div>
            <div className="tier-price">
              {formatUsdc(tier.price)} <span>/ {tier.durationDays} days</span>
            </div>
            <button
              className={`btn ${i === 1 ? "btn-accent" : "btn-ghost"}`}
              disabled={tx.status === "pending"}
              onClick={() => buy(tier.index, tier)}
            >
              {account ? (isMember ? "Renew" : "Join") : "Connect to join"}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function GoalCard({ goal, onDone }: { goal: Goal; onDone: () => void }) {
  const { account, connect, sendTx, tx } = useApp();
  const [amount, setAmount] = useState("10");
  const [mine, setMine] = useState<bigint>(0n);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const parsed = parseUsdc(amount);
  const pct = Math.min(100, Number((goal.raised * 100n) / (goal.target || 1n)));
  const ended = goal.deadline * 1000 <= now;
  const funded = goal.raised >= goal.target;
  const refundable = !goal.withdrawn && (goal.cancelled || (ended && !funded));

  useEffect(() => {
    if (account) {
      fetchContribution(goal.id, account).then(setMine).catch(() => setMine(0n));
    }
  }, [account, goal.id]);

  async function contribute() {
    if (!account) return connect();
    if (!parsed) return;
    if (await sendTx(`Contributing ${formatUsdc(parsed)}`, "contribute", [BigInt(goal.id)], parsed)) onDone();
  }
  async function refund() {
    if (await sendTx("Claiming your refund", "claimRefund", [BigInt(goal.id)])) onDone();
  }

  return (
    <section className="card" aria-label="Funding goal">
      <h2>Funding goal</h2>
      <p className="sub" style={{ marginBottom: 4, color: "var(--ink)", fontSize: 16, fontWeight: 600 }}>
        {goal.title}
      </p>
      <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${pct}% funded`}>
        <div className="progress-bar" style={{ width: `${pct}%` }} />
      </div>
      <div className="goal-meta">
        <span>
          <strong>{formatUsdc(goal.raised)}</strong> of {formatUsdc(goal.target)} raised ({pct}%)
        </span>
        <span>
          {goal.withdrawn
            ? "Funded and withdrawn"
            : goal.cancelled
              ? "Cancelled — refunds open"
              : ended
                ? funded
                  ? "Funded"
                  : "Ended below target — refunds open"
                : countdown(goal.deadline, now)}
        </span>
      </div>
      {!ended && !goal.withdrawn && !goal.cancelled && (
        <>
          <label className="field" style={{ marginTop: 16 }}>
            Your contribution (USDC)
            <input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
          </label>
          <button className="btn btn-primary btn-block" onClick={contribute} disabled={tx.status === "pending" || (Boolean(account) && !parsed)}>
            {account ? "Contribute to this goal" : "Connect wallet to contribute"}
          </button>
          <p className="fine-print">
            Contributions are held safely by the contract. If the goal misses its target by the
            deadline, you can claim every cent back.
          </p>
        </>
      )}
      {refundable && mine > 0n && (
        <button className="btn btn-accent btn-block" style={{ marginTop: 16 }} onClick={refund} disabled={tx.status === "pending"}>
          Claim my {formatUsdc(mine)} refund
        </button>
      )}
    </section>
  );
}

function SupporterWall({ tips }: { tips: TipEvent[] }) {
  return (
    <section className="card" aria-label="Supporter wall">
      <h2>Supporter wall</h2>
      <p className="sub">Recent tips, read directly from Arc.</p>
      {tips.length === 0 ? (
        <p style={{ color: "var(--muted)", margin: 0 }}>
          No tips yet. Be the first name on this wall.
        </p>
      ) : (
        <ul className="supporter-list">
          {tips.map((tip) => (
            <li key={tip.txHash}>
              <span className="supporter-amount">{formatUsdc(tip.amount)}</span>
              <span className="supporter-msg">{tip.message || "Sent a tip"}</span>
              <span className="supporter-from">{shortAddress(tip.from)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ShareCard({ creator }: { creator: CreatorProfile }) {
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const url = useMemo(
    () => `${window.location.origin}${window.location.pathname}#/@${creator.handle}`,
    [creator.handle]
  );
  useEffect(() => {
    QRCode.toDataURL(url, { width: 232, margin: 1, color: { dark: "#1c1917", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(""));
  }, [url]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard unavailable; the input stays selectable */
    }
  }

  return (
    <section className="card" aria-label="Share this page">
      <h3>Share this tip jar</h3>
      <p className="sub">Put the link in a bio, a video description, or print the QR code.</p>
      <div className="share-row">
        {qr && <img className="qr-img" src={qr} alt={`QR code linking to ${creator.displayName}'s tip page`} />}
        <div className="share-link">
          <input type="text" readOnly value={url} aria-label="Tip page link" onFocus={(e) => e.target.select()} />
          <button className="btn btn-ghost" onClick={copy}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </div>
      <div className="share-btns">
        <a
          className="btn btn-ghost btn-small"
          href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(
            `Support ${creator.displayName} on Jarful — tip in USDC on Arc:`
          )}&url=${encodeURIComponent(url)}`}
          target="_blank"
          rel="noreferrer noopener"
        >
          Share on X
        </a>
        <a
          className="btn btn-ghost btn-small"
          href={`https://wa.me/?text=${encodeURIComponent(
            `Support ${creator.displayName} on Jarful — tip in USDC on Arc: ${url}`
          )}`}
          target="_blank"
          rel="noreferrer noopener"
        >
          Share on WhatsApp
        </a>
      </div>
    </section>
  );
}

export default function CreatorPage({ handle }: { handle: string }) {
  const { account } = useApp();
  const [creator, setCreator] = useState<CreatorProfile | null | undefined>(undefined);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [tips, setTips] = useState<TipEvent[]>([]);
  const [memberUntil, setMemberUntil] = useState(0);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const found = await fetchCreator(handle);
      setCreator(found);
      if (found) {
        const [t, g, recent] = await Promise.all([
          fetchTiers(handle),
          fetchGoalsFor(handle),
          fetchRecentTips(handle).catch(() => [] as TipEvent[]),
        ]);
        setTiers(t);
        setGoals(g);
        setTips(recent);
      }
    } catch {
      setError("Could not reach the Arc network. Check your connection and refresh.");
      setCreator(null);
    }
  }, [handle]);

  useEffect(() => {
    setCreator(undefined);
    load();
  }, [load]);

  useEffect(() => {
    if (account) {
      fetchMembership(handle, account).then(setMemberUntil).catch(() => setMemberUntil(0));
    } else {
      setMemberUntil(0);
    }
  }, [account, handle, creator]);

  if (creator === undefined) {
    return (
      <div className="wrap section" aria-busy="true" aria-label="Loading creator page">
        <div className="skeleton skeleton-hero" />
        <div className="creator-layout">
          <div className="stack">
            <div className="skeleton" />
            <div className="skeleton" />
          </div>
          <div className="skeleton" />
        </div>
      </div>
    );
  }
  if (!creator) {
    return (
      <div className="wrap section">
        <div className="empty-state">
          <h3>{error ? "Something went wrong" : `No creator called @${handle}`}</h3>
          <p>{error || "The handle may be mistyped, or this creator has not registered yet."}</p>
          <a className="btn btn-primary" href="#/">
            Browse creators
          </a>
        </div>
      </div>
    );
  }

  const activeGoal = goals.find((g) => !g.withdrawn) ?? goals[0];

  return (
    <div className="wrap">
      <header className="creator-hero">
        <Avatar name={creator.displayName} handle={creator.handle} large />
        <div>
          <h1>{creator.displayName}</h1>
          <div className="creator-handle">
            @{creator.handle} · {creator.category}
          </div>
          <p className="bio">{creator.bio}</p>
          {memberUntil * 1000 > Date.now() && (
            <p style={{ marginTop: 10 }}>
              <span className="member-badge">
                You're a member until {new Date(memberUntil * 1000).toLocaleDateString()}
              </span>
            </p>
          )}
        </div>
        <div className="creator-stats" style={{ borderTop: "none", marginLeft: "auto" }}>
          <div>
            <strong>{formatUsdc(creator.totalTipsReceived)}</strong>
            in tips
          </div>
          <div>
            <strong>{creator.supporterCount.toString()}</strong>
            supporters
          </div>
        </div>
      </header>

      <div className="creator-layout">
        <div className="stack">
          {activeGoal && <GoalCard goal={activeGoal} onDone={load} />}
          <Tiers creator={creator} tiers={tiers} memberUntil={memberUntil} onDone={load} />
          <SupporterWall tips={tips} />
        </div>
        <div className="stack">
          <TipWidget creator={creator} onDone={load} />
          <ShareCard creator={creator} />
        </div>
      </div>
    </div>
  );
}
