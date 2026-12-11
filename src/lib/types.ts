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
}

export type TxState =
  | { status: "idle" }
  | { status: "pending"; label: string }
  | { status: "success"; label: string; hash: string }
  | { status: "error"; label: string; message: string };
