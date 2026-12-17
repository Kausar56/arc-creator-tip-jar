export interface CreatorProfile {
  handle: string;
  displayName: string;
  bio: string;
  category: string;
  payout: string;
  totalTipsReceived: bigint;
  tipCount: bigint;
  totalMembershipRevenue: bigint;
  supporterCount: bigint;
}

export interface Tier {
  name: string;
  price: bigint;
  durationDays: number;
  active: boolean;
}

export interface Goal {
  id: number;
  creator: string;
  title: string;
  target: bigint;
  raised: bigint;
  deadline: number; // unix seconds
  withdrawn: boolean;
  cancelled: boolean;
}

export interface TipEvent {
  from: string;
  amount: bigint;
  message: string;
  txHash: string;
  blockNumber: bigint;
  logIndex: number;
}

export interface ActivityItem {
  kind: "tip" | "membership" | "goal" | "contribution";
  /** Creator handle when it can be resolved from the event, else null. */
  handle: string | null;
  displayName: string | null;
  from: string;
  amount: bigint | null;
  /** Tip message or goal title, when the event carries one. */
  note: string;
  txHash: string;
  blockNumber: bigint;
  logIndex: number;
  timestamp: number | null; // unix seconds, from the block
}

export type TxState =
  | { status: "idle" }
  | { status: "pending"; label: string; detail?: string }
  | { status: "success"; label: string; hash: string }
  | { status: "error"; label: string; message: string };
