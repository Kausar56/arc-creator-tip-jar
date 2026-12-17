import {
  createPublicClient,
  http,
  keccak256,
  toBytes,
  type PublicClient,
} from "viem";
import { activeChain, tipJarAddress } from "./config";
import { tipJarAbi } from "./abi";
import type { ActivityItem, CreatorProfile, Goal, Tier, TipEvent } from "./types";

export const publicClient: PublicClient = createPublicClient({
  chain: activeChain,
  transport: http(),
});

const read = (functionName: string, args: unknown[] = []) =>
  // viem's generic readContract typing is awkward with a shared helper;
  // callers cast the result to the shape declared in types.ts.
  (publicClient.readContract as (params: unknown) => Promise<unknown>)({
    address: tipJarAddress,
    abi: tipJarAbi,
    functionName,
    args,
  });

export async function fetchCreators(): Promise<CreatorProfile[]> {
  const count = Number((await read("creatorCount")) as bigint);
  if (count === 0) return [];
  const handles: string[] = [];
  for (let offset = 0; offset < count; offset += 200) {
    const page = (await read("getHandles", [BigInt(offset), 200n])) as string[];
    handles.push(...page);
    if (page.length === 0) break;
  }
  return Promise.all(
    handles.map(async (handle) => (await read("getCreator", [handle])) as CreatorProfile)
  );
}

export async function fetchCreator(handle: string): Promise<CreatorProfile | null> {
  const exists = (await read("creatorExists", [handle])) as boolean;
  if (!exists) return null;
  return (await read("getCreator", [handle])) as CreatorProfile;
}

export async function fetchTiers(handle: string): Promise<Tier[]> {
  const tiers = (await read("getTiers", [handle])) as Tier[];
  return tiers.map((t) => ({ ...t, durationDays: Number(t.durationDays) }));
}

export async function fetchGoalsFor(handle: string): Promise<Goal[]> {
  const count = Number((await read("goalCount")) as bigint);
  const key = keccak256(toBytes(handle));
  const goals: Goal[] = [];
  // Goal ids are sequential; scan newest first and cap the work for the UI.
  for (let id = count - 1; id >= 0 && id >= count - 100; id--) {
    const g = (await read("getGoal", [BigInt(id)])) as {
      creatorKey: string;
      creator: string;
      title: string;
      target: bigint;
      raised: bigint;
      deadline: bigint;
      withdrawn: boolean;
      cancelled: boolean;
    };
    if (g.creatorKey.toLowerCase() === key.toLowerCase()) {
      goals.push({
        id,
        creator: g.creator,
        title: g.title,
        target: g.target,
        raised: g.raised,
        deadline: Number(g.deadline),
        withdrawn: g.withdrawn,
        cancelled: g.cancelled,
      });
    }
  }
  return goals;
}

interface RawLog {
  eventName: string;
  args: Record<string, unknown>;
  transactionHash: string;
  blockNumber: bigint;
  logIndex: number;
}

/**
 * Newest logs for the given events, scanning backwards in small windows.
 * Arc's public RPC rejects ranges over ~5k blocks, so one big
 * from-genesis query fails; windows stop early once we have enough.
 */
async function fetchLogs(
  eventNames: string[],
  limit: number,
  args?: Record<string, unknown>
): Promise<RawLog[]> {
  const events = tipJarAbi.filter((e) => e.type === "event" && eventNames.includes(e.name));
  const WINDOW = 4000n;
  const MAX_WINDOWS = 50; // ~200k blocks of history, then we stop
  const latest = await publicClient.getBlockNumber();
  const found: RawLog[] = [];

  // Windows go out in parallel batches; we stop after a batch once
  // we have enough, since everything older would sort below anyway.
  const BATCH = 10;
  for (let start = 0; start < MAX_WINDOWS && found.length < limit; start += BATCH) {
    const ranges: Array<{ fromBlock: bigint; toBlock: bigint }> = [];
    for (let i = start; i < Math.min(start + BATCH, MAX_WINDOWS); i++) {
      const toBlock = latest - WINDOW * BigInt(i);
      if (toBlock < 0n) break;
      ranges.push({ fromBlock: toBlock > WINDOW ? toBlock - WINDOW + 1n : 0n, toBlock });
    }
    if (ranges.length === 0) break;
    const batches = await Promise.all(
      ranges.map((range) =>
        (publicClient.getLogs as (params: unknown) => Promise<RawLog[]>)({
          address: tipJarAddress,
          events,
          args,
          ...range,
        })
      )
    );
    for (const logs of batches) found.push(...logs);
    if (ranges[ranges.length - 1].fromBlock === 0n) break;
  }

  return found.sort((a, b) =>
    a.blockNumber === b.blockNumber
      ? b.logIndex - a.logIndex
      : a.blockNumber > b.blockNumber
        ? -1
        : 1
  );
}

export async function fetchRecentTips(handle: string): Promise<TipEvent[]> {
  const logs = await fetchLogs(["TipSent"], 30, { handleKey: keccak256(toBytes(handle)) });
  return logs.slice(0, 30).map((log) => ({
    from: log.args.from as string,
    amount: log.args.amount as bigint,
    message: log.args.message as string,
    txHash: log.transactionHash,
    blockNumber: log.blockNumber,
  }));
}

export async function fetchMyHandle(account: string): Promise<string> {
  return (await read("handleOf", [account])) as string;
}

export async function fetchMembership(handle: string, account: string) {
  const key = keccak256(toBytes(handle));
  const expiry = (await read("membershipExpiry", [key, account])) as bigint;
  return Number(expiry);
}

export async function fetchContribution(goalId: number, account: string): Promise<bigint> {
  return (await read("contributionOf", [BigInt(goalId), account])) as bigint;
}

/**
 * Latest onchain activity across every creator: tips, memberships,
 * new goals and goal contributions, newest first.
 *
 * Events carry the plain handle plus its indexed hash, so activity rows
 * resolve directly; goal contributions resolve via the goal's creator.
 */
export async function fetchActivity(creators: CreatorProfile[]): Promise<ActivityItem[]> {
  const byHandleHash = new Map(
    creators.map((c) => [keccak256(toBytes(c.handle)).toLowerCase(), c])
  );
  const resolve = (hash: unknown) =>
    typeof hash === "string" ? byHandleHash.get(hash.toLowerCase()) ?? null : null;
  const byHandle = new Map(creators.map((c) => [c.handle, c]));
  const resolveHandle = (handle: unknown) =>
    typeof handle === "string" ? byHandle.get(handle) ?? null : null;

  const logs = await fetchLogs(
    ["TipSent", "MembershipPurchased", "GoalCreated", "GoalContribution"],
    12
  );
  const tips = logs.filter((l) => l.eventName === "TipSent");
  const memberships = logs.filter((l) => l.eventName === "MembershipPurchased");
  const goals = logs.filter((l) => l.eventName === "GoalCreated");
  const contributions = logs.filter((l) => l.eventName === "GoalContribution");

  const goalCreator = new Map<number, CreatorProfile | null>();
  await Promise.all(
    [...new Set(contributions.map((l) => Number(l.args.goalId)))].map(async (goalId) => {
      try {
        const g = (await read("getGoal", [BigInt(goalId)])) as { creatorKey: string };
        goalCreator.set(goalId, resolve(g.creatorKey));
      } catch {
        goalCreator.set(goalId, null);
      }
    })
  );

  const base = (log: RawLog) => ({
    txHash: log.transactionHash,
    blockNumber: log.blockNumber,
    logIndex: log.logIndex,
    timestamp: null as number | null,
  });

  const items: ActivityItem[] = [
    ...tips.map((log) => {
      const c = resolveHandle(log.args.handle);
      return {
        ...base(log),
        kind: "tip" as const,
        handle: c?.handle ?? null,
        displayName: c?.displayName ?? null,
        from: log.args.from as string,
        amount: log.args.amount as bigint,
        note: (log.args.message as string) || "",
      };
    }),
    ...memberships.map((log) => {
      const c = resolveHandle(log.args.handle);
      return {
        ...base(log),
        kind: "membership" as const,
        handle: c?.handle ?? null,
        displayName: c?.displayName ?? null,
        from: log.args.member as string,
        amount: log.args.price as bigint,
        note: "",
      };
    }),
    ...goals.map((log) => {
      const c = resolveHandle(log.args.handle);
      return {
        ...base(log),
        kind: "goal" as const,
        handle: c?.handle ?? null,
        displayName: c?.displayName ?? null,
        from: log.args.creator as string,
        amount: log.args.target as bigint,
        note: (log.args.title as string) || "",
      };
    }),
    ...contributions.map((log) => {
      const c = goalCreator.get(Number(log.args.goalId)) ?? null;
      return {
        ...base(log),
        kind: "contribution" as const,
        handle: c?.handle ?? null,
        displayName: c?.displayName ?? null,
        from: log.args.contributor as string,
        amount: log.args.amount as bigint,
        note: "",
      };
    }),
  ]
    .sort((a, b) =>
      a.blockNumber === b.blockNumber
        ? b.logIndex - a.logIndex
        : a.blockNumber > b.blockNumber
          ? -1
          : 1
    )
    .slice(0, 12);

  // One block lookup per distinct block, for "x ago" labels.
  const blocks = [...new Set(items.map((i) => i.blockNumber))];
  const times = new Map<bigint, number>();
  await Promise.all(
    blocks.map(async (blockNumber) => {
      try {
        const block = await publicClient.getBlock({ blockNumber });
        times.set(blockNumber, Number(block.timestamp));
      } catch {
        /* label just stays empty */
      }
    })
  );
  for (const item of items) item.timestamp = times.get(item.blockNumber) ?? null;
  return items;
}
