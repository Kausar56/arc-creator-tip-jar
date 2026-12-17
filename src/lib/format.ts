import { formatEther, parseEther } from "viem";

/** Arc's native USDC uses 18 decimals, so ether units == dollars here. */
export function formatUsdc(value: bigint): string {
  if (value === 0n) return "$0";
  if (value < 0n) return "-" + formatUsdc(-value);
  // String math on the exact decimal, so big totals never lose cents to
  // float rounding the way Number(formatEther(...)) would.
  const [whole, frac = ""] = formatEther(value).split(".");
  const cents = (frac + "00").slice(0, 2);
  const wholeNum = BigInt(whole);
  if (wholeNum === 0n && cents === "00") return "<$0.01";
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  // Whole dollars for big amounts, cents where they still matter.
  return wholeNum >= 1000n ? `$${grouped}` : `$${grouped}.${cents}`;
}

export function parseUsdc(input: string): bigint | null {
  // Accept what people actually type: "$5", "1,000", ".5", "5."
  const trimmed = input.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^(\d+(\.\d{0,6})?|\.\d{1,6})$/.test(trimmed)) return null;
  try {
    const value = parseEther(trimmed.startsWith(".") ? "0" + trimmed : trimmed);
    return value > 0n ? value : null;
  } catch {
    return null;
  }
}

export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}

export function timeLeft(deadlineSeconds: number): string {
  const diff = deadlineSeconds - Math.floor(Date.now() / 1000);
  if (diff <= 0) return "ended";
  const days = Math.floor(diff / 86400);
  if (days >= 1) return `${days} day${days === 1 ? "" : "s"} left`;
  const hours = Math.floor(diff / 3600);
  if (hours >= 1) return `${hours} hour${hours === 1 ? "" : "s"} left`;
  return `${Math.max(1, Math.floor(diff / 60))} min left`;
}

/** Deterministic blue gradient per handle, for creator avatars. */
export function avatarGradient(handle: string): string {
  let hash = 0;
  for (const ch of handle) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = 200 + (hash % 70);
  return `linear-gradient(135deg, hsl(${hue} 72% 42%), hsl(${hue - 18} 85% 36%))`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    // Array.from keeps emoji / non-BMP first letters whole.
    .map((w) => Array.from(w)[0]!.toUpperCase())
    .join("");
}

/** UTF-8 byte length — the contract's string limits are byte limits. */
export function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export const RESERVED_HANDLES = new Set([
  "admin", "support", "official", "jarful", "arc",
  "circle", "moderator", "team", "help", "system",
]);

/** Same rules as the contract, so the form can explain before signing. */
export function handleProblem(handle: string): string {
  if (!handle) return "";
  if (handle.length < 3) return "At least 3 characters.";
  if (handle.length > 24) return "At most 24 characters.";
  if (!/^[a-z]/.test(handle)) return "Must start with a letter.";
  if (!/^[a-z0-9_]+$/.test(handle)) return "Lowercase letters, numbers and underscore only.";
  if (RESERVED_HANDLES.has(handle)) return "That handle is reserved.";
  return "";
}

/** Live countdown for a goal deadline, e.g. "3d 4h left", "9m 12s left". */
export function countdown(deadlineSeconds: number, nowMs: number): string {
  const diff = deadlineSeconds - Math.floor(nowMs / 1000);
  if (diff <= 0) return "ended";
  const d = Math.floor(diff / 86400);
  const h = Math.floor((diff % 86400) / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const sec = diff % 60;
  if (d >= 1) return `${d}d ${h}h left`;
  if (h >= 1) return `${h}h ${m}m left`;
  if (m >= 1) return `${m}m ${sec}s left`;
  return `${sec}s left`;
}

export function timeAgo(unixSeconds: number): string {
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSeconds);
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  const days = Math.floor(diff / 86400);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}
