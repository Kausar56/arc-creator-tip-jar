import { formatEther, parseEther } from "viem";

/** Arc's native USDC uses 18 decimals, so ether units == dollars here. */
export function formatUsdc(value: bigint): string {
  const n = Number(formatEther(value));
  if (n === 0) return "$0";
  if (n < 0.01) return "<$0.01";
  return "$" + n.toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : 2 });
}

export function parseUsdc(input: string): bigint | null {
  const trimmed = input.trim().replace(/^\$/, "");
  if (!/^\d+(\.\d{1,6})?$/.test(trimmed)) return null;
  try {
    const value = parseEther(trimmed);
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

/** Deterministic warm gradient per handle, for creator avatars. */
export function avatarGradient(handle: string): string {
  let hash = 0;
  for (const ch of handle) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = hash % 360;
  return `linear-gradient(135deg, hsl(${hue} 72% 52%), hsl(${(hue + 48) % 360} 78% 42%))`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}
