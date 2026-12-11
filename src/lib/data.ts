import {
  createPublicClient,
  http,
  keccak256,
  parseEther,
  toBytes,
  type PublicClient,
} from "viem";
import { activeChain, isDeployed, tipJarAddress } from "./config";
import { tipJarAbi } from "./abi";
import type { CreatorProfile, Goal, Tier, TipEvent } from "./types";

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
  const handles = (await read("getHandles", [0n, BigInt(Math.min(count, 200))])) as string[];
  const creators = await Promise.all(
    handles.map(async (handle) => (await read("getCreator", [handle])) as CreatorProfile)
  );
  return creators;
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

export async function fetchRecentTips(handle: string): Promise<TipEvent[]> {
  const event = tipJarAbi.find((e) => e.type === "event" && e.name === "TipSent");
  const getLogs = (fromBlock: bigint) =>
    (publicClient.getLogs as (params: unknown) => Promise<unknown[]>)({
      address: tipJarAddress,
      event,
      args: { handle },
      fromBlock,
      toBlock: "latest",
    });
  let logs: unknown[];
  try {
    logs = await getLogs(0n);
  } catch {
    // Some RPCs cap log ranges; fall back to a recent window.
    const latest = await publicClient.getBlockNumber();
    logs = await getLogs(latest > 100_000n ? latest - 100_000n : 0n);
  }
  return (logs as Array<{ args: { from: string; amount: bigint; message: string }; transactionHash: string; blockNumber: bigint }>)
    .map((log) => ({
      from: log.args.from,
      amount: log.args.amount,
      message: log.args.message,
      txHash: log.transactionHash,
      blockNumber: log.blockNumber,
    }))
    .reverse()
    .slice(0, 30);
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

// ---------------------------------------------------------------------------
// Preview data. Shown ONLY when no contract address is configured, and the UI
// labels it as preview everywhere it appears. These are not real creators,
// balances, or transactions.
// ---------------------------------------------------------------------------

export const previewCreators: CreatorProfile[] = [
  {
    handle: "savannakin",
    displayName: "SavannaKin Wildlife",
    bio: "Daily wildlife films and photos from the African savanna, made for animal lovers everywhere.",
    category: "Wildlife",
    payout: "0x0000000000000000000000000000000000000000",
    totalTipsReceived: parseEther("1284"),
    tipCount: 342n,
    totalMembershipRevenue: parseEther("516"),
    supporterCount: 289n,
  },
  {
    handle: "maya_draws",
    displayName: "Maya Draws",
    bio: "Watercolor illustrator sharing a new painting every morning, plus free tutorials on Sundays.",
    category: "Art",
    payout: "0x0000000000000000000000000000000000000000",
    totalTipsReceived: parseEther("864"),
    tipCount: 210n,
    totalMembershipRevenue: parseEther("342"),
    supporterCount: 176n,
  },
  {
    handle: "lofi_lena",
    displayName: "Lena Park",
    bio: "Independent musician. Lo-fi piano sessions recorded live from a small studio in Seoul.",
    category: "Music",
    payout: "0x0000000000000000000000000000000000000000",
    totalTipsReceived: parseEther("1930"),
    tipCount: 508n,
    totalMembershipRevenue: parseEther("720"),
    supporterCount: 431n,
  },
  {
    handle: "codewithsam",
    displayName: "Sam Okafor",
    bio: "Teaching web development in plain language. New open-source lesson every week.",
    category: "Education",
    payout: "0x0000000000000000000000000000000000000000",
    totalTipsReceived: parseEther("642"),
    tipCount: 158n,
    totalMembershipRevenue: parseEther("288"),
    supporterCount: 121n,
  },
  {
    handle: "trailnotes",
    displayName: "Trail Notes",
    bio: "Hiking routes, honest gear reviews and mountain photography from the Rockies.",
    category: "Travel",
    payout: "0x0000000000000000000000000000000000000000",
    totalTipsReceived: parseEther("417"),
    tipCount: 96n,
    totalMembershipRevenue: parseEther("144"),
    supporterCount: 83n,
  },
  {
    handle: "tinykitchen",
    displayName: "Tiny Kitchen",
    bio: "Big flavors from a very small kitchen. Budget recipes anyone can cook in 20 minutes.",
    category: "Food",
    payout: "0x0000000000000000000000000000000000000000",
    totalTipsReceived: parseEther("975"),
    tipCount: 264n,
    totalMembershipRevenue: parseEther("396"),
    supporterCount: 203n,
  },
];

export const previewTiers: Tier[] = [
  { name: "Supporter", price: parseEther("3"), durationDays: 30, active: true },
  { name: "Patron", price: parseEther("10"), durationDays: 30, active: true },
  { name: "Inner Circle", price: parseEther("25"), durationDays: 30, active: true },
];

export function previewGoal(handle: string): Goal {
  return {
    id: -1,
    creator: "0x0000000000000000000000000000000000000000",
    title:
      handle === "savannakin"
        ? "A telephoto lens for closer wildlife films"
        : "New equipment for better weekly content",
    target: parseEther("500"),
    raised: parseEther("318"),
    deadline: Math.floor(Date.now() / 1000) + 12 * 86400,
    withdrawn: false,
    cancelled: false,
  };
}

export { isDeployed };
