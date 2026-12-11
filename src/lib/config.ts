import { defineChain } from "viem";

/**
 * Single source of truth for Arc network configuration.
 * Switch testnet -> mainnet with VITE_ARC_NETWORK=mainnet and the
 * mainnet contract address in VITE_TIPJAR_ADDRESS. No code changes needed.
 * Values verified against https://docs.arc.io
 */
export const arcTestnet = defineChain({
  id: 5042002,
  name: "Arc Testnet",
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.testnet.arc.io"] } },
  blockExplorers: {
    default: { name: "Arc Testnet Explorer", url: "https://explorer.testnet.arc.io" },
  },
  testnet: true,
});

export const arcMainnet = defineChain({
  id: 5042,
  name: "Arc",
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.arc.io"] } },
  blockExplorers: {
    default: { name: "Arc Explorer", url: "https://explorer.arc.io" },
  },
});

const networkName = (import.meta.env.VITE_ARC_NETWORK as string | undefined) ?? "testnet";

export const activeChain = networkName === "mainnet" ? arcMainnet : arcTestnet;
export const isMainnet = activeChain.id === arcMainnet.id;

/**
 * Deployed CreatorTipJar address. Defaults to the live Arc Testnet
 * deployment so the app shows real onchain data out of the box;
 * override with VITE_TIPJAR_ADDRESS (required on mainnet).
 */
const TESTNET_DEPLOYMENT = "0x5dDcdc4e65a219605c112CaafEE176084cD7966D";
export const tipJarAddress = (
  ((import.meta.env.VITE_TIPJAR_ADDRESS as string | undefined) ?? "").trim() ||
  (isMainnet ? "" : TESTNET_DEPLOYMENT)
) as `0x${string}` | "";

export const isDeployed = /^0x[0-9a-fA-F]{40}$/.test(tipJarAddress);

export const explorerTxUrl = (hash: string) =>
  `${activeChain.blockExplorers.default.url}/tx/${hash}`;
export const explorerAddressUrl = (address: string) =>
  `${activeChain.blockExplorers.default.url}/address/${address}`;

export const FAUCET_URL = "https://faucet.circle.com";
