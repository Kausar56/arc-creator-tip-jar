import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { explorerTxUrl, FAUCET_URL, isMainnet } from "../lib/config";
import {
  fetchContribution,
  fetchCreator,
  fetchGoalsFor,
  fetchMembership,
  fetchRecentTips,
  fetchTiers,
} from "../lib/data";
import { byteLength, countdown, formatUsdc, parseUsdc, shortAddress } from "../lib/format";
import type { CreatorProfile, Goal, Tier, TipEvent } from "../lib/types";
import { useApp } from "../state";
import { Avatar } from "./ui";

const PRESETS = ["1", "5", "10"];

function TipWidget({ creator, onDone }: { creator: CreatorProfile; onDone: () => void }) {
  const { account, connect, sendTx, tx } = useApp();
  const [amount, setAmount] = useState("5");
  const [custom, setCustom] = useState("");
  const [customMode, setCustomMode] = useState(false);
  const [message, setMessage] = useState("");
  const effective = customMode ? custom : amount;
  const parsed = parseUsdc(effective);
  const busy = tx.status === "pending";
  const messageBytes = byteLength(message.trim());
  const messageTooLong = messageBytes > 280;
  const isSelf = Boolean(account) && account!.toLowerCase() === creator.payout.toLowerCase();

  async function submit() {
    if (!account) return connect();
    if (!parsed) return;
    const ok = await sendTx(
      `Sending ${formatUsdc(parsed)} to ${creator.displayName}`,
      "tip",
      [creator.handle, message.trim()],
      parsed
    );
    if (ok) {
      setMessage("");
      setCustom("");
      setCustomMode(false);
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
            className={`amount-btn ${!customMode && amount === p ? "active" : ""}`}
            onClick={() => {
              setAmount(p);
              setCustomMode(false);
            }}
            aria-pressed={!customMode && amount === p}
          >
            ${p}
          </button>
        ))}
        <button
          type="button"
          className={`amount-btn ${customMode ? "active" : ""}`}
          onClick={() => setCustomMode(true)}
          aria-pressed={customMode}
        >
          Custom
        </button>
      </div>
      {customMode && (
        <label className="field">
          Custom amount (USDC)
          <input
            type="text"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            inputMode="decimal"
            placeholder="20"
            autoFocus
            aria-invalid={custom !== "" && !parsed}
          />
          {custom !== "" && !parsed && <span className="hint hint-error">Enter an amount like 2.50</span>}
        </label>
      )}
      <label className="field">
        Message <span className="hint">Optional, shown on the supporter wall. {messageBytes}/280 bytes{messageTooLong ? " — too long, please shorten it" : ""}</span>
        <textarea
          rows={2}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Keep up the great work!"
        />
      </label>
      <button className="btn btn-accent btn-block" onClick={submit} disabled={busy || isSelf || messageTooLong || (Boolean(account) && !parsed)}>
        {isSelf
          ? "This is your own jar"
          : !account
            ? "Connect wallet to tip"
            : messageTooLong
              ? "Message is too long"
              : parsed
                ? `Tip ${formatUsdc(parsed)}`
                : "Enter an amount"}
      </button>
      {isSelf && <p className="fine-print">Share this page with your fans — self-tips are blocked so your stats stay honest.</p>}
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
        Back {creator.displayName} with a membership.{" "}
        {isMember && (
          <span className="member-badge">
            You're a member until {new Date(memberUntil * 1000).toLocaleDateString()} ({Math.max(1, Math.ceil((memberUntil * 1000 - Date.now()) / 86400000))} days left)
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
  const graceOver = goal.deadline * 1000 + 90 * 86400_000 <= now;
  const refundable = !goal.withdrawn && (goal.cancelled || (ended && !funded) || graceOver);
  const remaining = goal.target > goal.raised ? goal.target - goal.raised : 0n;

  useEffect(() => {
    let cancelled = false;
    setMine(0n);
    if (account) {
      fetchContribution(goal.id, account)
        .then((v) => { if (!cancelled) setMine(v); })
        .catch(() => { if (!cancelled) setMine(0n); });
    }
    return () => { cancelled = true; };
  }, [account, goal.id, goal.raised]);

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
                  ? graceOver
                    ? "Unclaimed — refunds open"
                    : "Funded — waiting for the creator to withdraw"
                  : "Ended below target — refunds open"
                : countdown(goal.deadline, now)}
        </span>
      </div>
      {!ended && !goal.withdrawn && !goal.cancelled && (
        <>
          <label className="field" style={{ marginTop: 16 }}>
            Your contribution (USDC)
            <input type="text" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-invalid={amount !== "" && !parsed} />
          </label>
          {remaining > 0n && (
            <button type="button" className="link-btn" onClick={() => setAmount(String(Number(remaining) / 1e18))}>
              Fill the remaining {formatUsdc(remaining)}
            </button>
          )}
          <button className="btn btn-primary btn-block" onClick={contribute} disabled={tx.status === "pending" || (Boolean(account) && !parsed)}>
            {account ? "Contribute to this goal" : "Connect wallet to contribute"}
          </button>
          <p className="fine-print">
            Held by the contract, not the creator. Reach the target and the creator can withdraw;
            miss it and you claim every cent back.
            {parsed && remaining > 0n && parsed > remaining
              ? ` Note: only ${formatUsdc(remaining)} is needed — the extra goes to the creator too.`
              : ""}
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
            <li key={`${tip.txHash}-${tip.logIndex}`}>
              <span className="supporter-amount">{formatUsdc(tip.amount)}</span>
              <span className="supporter-msg">{tip.message || "Sent a tip"}</span>
              <span className="supporter-from">
                {shortAddress(tip.from)}{" "}
                <a href={explorerTxUrl(tip.txHash)} target="_blank" rel="noreferrer" aria-label="View this tip on the Arc explorer">
                  ↗
                </a>
              </span>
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
    QRCode.toDataURL(url, { width: 232, margin: 1, color: { dark: "#050a14", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(""));
  }, [url]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function nativeShare() {
    try {
      await navigator.share({
        title: `${creator.displayName} on Jarful`,
        text: `Support ${creator.displayName} — tip in USDC on Arc:`,
        url,
      });
    } catch {
      /* user closed the share sheet */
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
        {"share" in navigator && (
          <button type="button" className="btn btn-accent btn-small" onClick={nativeShare}>
            Share…
          </button>
        )}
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
    setError("");
    try {
      const found = await fetchCreator(handle);
      setCreator(found);
      if (found) {
        // One failing read should not blank the whole page.
        const [t, g, recent] = await Promise.allSettled([
          fetchTiers(handle),
          fetchGoalsFor(handle),
          fetchRecentTips(handle),
        ]);
        if (t.status === "fulfilled") setTiers(t.value);
        if (g.status === "fulfilled") setGoals(g.value);
        if (recent.status === "fulfilled") setTips(recent.value);
      }
    } catch {
      setError("Could not reach the Arc network. Check your connection and try again.");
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
          {error ? (
            <button className="btn btn-accent" onClick={() => { setCreator(undefined); load(); }}>
              Try again
            </button>
          ) : (
            <a className="btn btn-primary" href="#/">
              Browse creators
            </a>
          )}
        </div>
      </div>
    );
  }

  const sortedGoals = [...goals].sort((a, b) => {
    const rank = (g: Goal) =>
      g.withdrawn ? 3 : g.cancelled || g.deadline * 1000 <= Date.now() ? 1 : 0;
    return rank(a) - rank(b) || b.id - a.id;
  });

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
                You're a member until {new Date(memberUntil * 1000).toLocaleDateString()} ({Math.max(1, Math.ceil((memberUntil * 1000 - Date.now()) / 86400000))} days left)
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
        <div className="stack stack-main">
          {sortedGoals.map((goal) => (
            <GoalCard key={goal.id} goal={goal} onDone={load} />
          ))}
          <Tiers creator={creator} tiers={tiers} memberUntil={memberUntil} onDone={load} />
          <SupporterWall tips={tips} />
        </div>
        <div className="stack stack-side">
          <TipWidget creator={creator} onDone={load} />
          <ShareCard creator={creator} />
        </div>
      </div>
    </div>
  );
}
