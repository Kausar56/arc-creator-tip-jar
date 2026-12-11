import { activeChain, explorerTxUrl, isDeployed, isMainnet } from "../lib/config";
import { avatarGradient, formatUsdc, initials } from "../lib/format";
import type { CreatorProfile } from "../lib/types";
import { useApp } from "../state";

export function Avatar({ name, handle, large }: { name: string; handle: string; large?: boolean }) {
  return (
    <div
      className={large ? "avatar avatar-lg" : "avatar"}
      style={{ background: avatarGradient(handle) }}
      aria-hidden="true"
    >
      {initials(name)}
    </div>
  );
}

export function NetworkStatus() {
  return (
    <span
      className={`status-pill ${isDeployed ? "live" : "preview"}`}
      title={
        isDeployed
          ? `Connected to the CreatorTipJar contract on ${activeChain.name}`
          : "Contract not deployed yet — showing labelled preview data"
      }
    >
      <span className="status-dot" />
      {isMainnet ? "Arc Mainnet" : "Arc Testnet"}
      {isDeployed ? " · Live" : " · Preview"}
    </span>
  );
}

export function CreatorCard({ creator }: { creator: CreatorProfile }) {
  return (
    <article className="card creator-card">
      <div className="creator-top">
        <Avatar name={creator.displayName} handle={creator.handle} />
        <div>
          <div className="creator-name">{creator.displayName}</div>
          <div className="creator-handle">@{creator.handle}</div>
        </div>
        <span className="category-chip">{creator.category}</span>
      </div>
      <p className="creator-bio">{creator.bio}</p>
      <div className="creator-stats">
        <div>
          <strong>{formatUsdc(creator.totalTipsReceived)}</strong>
          in tips
        </div>
        <div>
          <strong>{creator.supporterCount.toString()}</strong>
          supporters
        </div>
        <div>
          <strong>{creator.tipCount.toString()}</strong>
          tips sent
        </div>
      </div>
      <a className="btn btn-ghost btn-block" href={`#/@${creator.handle}`}>
        Support {creator.displayName.split(" ")[0]}
      </a>
    </article>
  );
}

export function TxBanner() {
  const { tx, clearTx } = useApp();
  if (tx.status === "idle") return null;
  return (
    <div className={`tx-banner ${tx.status}`} role="status" aria-live="polite">
      {tx.status === "pending" && <span className="spinner" aria-hidden="true" />}
      <div>
        <strong>
          {tx.status === "pending" && `${tx.label}… confirm in your wallet`}
          {tx.status === "success" && `${tx.label} — done!`}
          {tx.status === "error" && tx.label}
        </strong>
        {tx.status === "success" && (
          <div>
            <a href={explorerTxUrl(tx.hash)} target="_blank" rel="noreferrer">
              View on Arc explorer
            </a>
          </div>
        )}
        {tx.status === "error" && <div>{tx.message}</div>}
      </div>
      <button className="close" onClick={clearTx} aria-label="Dismiss">
        ×
      </button>
    </div>
  );
}

export function PreviewNotice({ compact }: { compact?: boolean }) {
  if (isDeployed) return null;
  return (
    <div className="preview-banner" role="note">
      <strong>Preview mode.</strong>{" "}
      {compact
        ? "Sample creators for design preview — not real people or balances."
        : "The contract is not deployed to Arc Testnet yet, so creators and amounts below are sample data for preview only. Once deployed, this page reads real onchain data automatically."}
    </div>
  );
}
