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
const TESTNET_DEPLOYMENT = "0x2A353af077dC384aE259AFfb0d6C2879AdB2CDEA";
const envAddress = ((import.meta.env.VITE_TIPJAR_ADDRESS as string | undefined) ?? "").trim();
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/**
 * Fail closed: an invalid env address, or mainnet without an explicit
 * address, must never silently point the app at the testnet contract
 * (or at garbage). Empty address = not configured; the UI says so.
 */
export const tipJarAddress = (
  envAddress ? (ADDRESS_RE.test(envAddress) ? envAddress : "") : isMainnet ? "" : TESTNET_DEPLOYMENT
) as `0x${string}` | "";
export const isConfigured = tipJarAddress !== "";
export const configError = envAddress && !ADDRESS_RE.test(envAddress)
  ? "VITE_TIPJAR_ADDRESS is not a valid contract address."
  : !isConfigured
    ? "No CreatorTipJar address is configured for this network yet."
    : "";

export const explorerTxUrl = (hash: string) =>
  `${activeChain.blockExplorers.default.url}/tx/${hash}`;
export const explorerAddressUrl = (address: string) =>
  `${activeChain.blockExplorers.default.url}/address/${address}`;

export const FAUCET_URL = "https://faucet.circle.com";
