import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createWalletClient,
  custom,
  type EIP1193Provider,
} from "viem";
import { activeChain, configError, isConfigured, tipJarAddress } from "./lib/config";
import { tipJarAbi } from "./lib/abi";
import { publicClient } from "./lib/data";
import type { TxState } from "./lib/types";

interface AppState {
  account: string | null;
  chainId: number | null;
  walletReady: boolean; // connected AND on the Arc network
  hasWallet: boolean;
  tx: TxState;
  connect: () => Promise<{ account: string; chainId: number } | null>;
  disconnect: () => void;
  switchNetwork: () => Promise<void>;
  sendTx: (label: string, functionName: string, args: unknown[], value?: bigint) => Promise<boolean>;
  clearTx: () => void;
}

const Ctx = createContext<AppState | null>(null);

function injected(): EIP1193Provider | undefined {
  return (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
}

const CONTRACT_ERRORS: Record<string, string> = {
  HandleTaken: "That handle is already taken. Try another one.",
  ReservedHandle: "That handle is reserved. Try another one.",
  AlreadyRegistered: "This wallet already has a creator profile.",
  CreatorNotFound: "That creator does not exist (yet). Check the handle.",
  ContractPaused: "Jarful is paused for maintenance. Refunds and funded withdrawals still work.",
  InvalidAmount: "Enter an amount above zero.",
  MessageTooLong: "That message is too long — 280 bytes max (emoji and non-English text count for more).",
  InvalidProfile: "Check the name, bio and category lengths and try again.",
  InvalidHandle: "Handles are 3-24 characters: lowercase letters, numbers, underscore, starting with a letter.",
  InvalidTier: "Check the tier name, price and duration (1-365 days).",
  TierInactive: "That membership tier is not on sale right now.",
  WrongPayment: "The price changed since the page loaded. Refresh and try again.",
  GoalClosed: "That goal is closed.",
  GoalNotFunded: "The goal has not reached its target yet, so it cannot be withdrawn.",
  GoalNotRefundable: "This goal is not refundable yet.",
  NothingToRefund: "There is no refund waiting for this wallet on that goal.",
  NotGoalCreator: "Only the goal's creator can do that.",
  SelfSupport: "You cannot tip, join or fund your own jar — that would inflate your own stats.",
  WithdrawWindowClosed: "The withdraw window for this goal has closed; contributors can refund instead.",
  TransferFailed: "The receiving wallet rejected the payment, so nothing was sent.",
};

function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: number })?.code;
  if (code === 4001 || /user rejected|denied/i.test(message))
    return "You cancelled the request in your wallet.";
  if (/insufficient funds/i.test(message))
    return "Not enough USDC in your wallet. On Arc, USDC pays both the amount and the network fee.";
  for (const [name, text] of Object.entries(CONTRACT_ERRORS)) {
    if (message.includes(name)) return text;
  }
  if (/timed out|timeout/i.test(message))
    return "The network took too long to answer. Check the explorer before retrying — your transaction may still land.";
  if (/fetch|network|RPC|HTTP request failed/i.test(message))
    return "Could not reach the Arc network. Check your connection and try again.";
  const short = message.split("\n")[0];
  return short.length > 180 ? short.slice(0, 180) + "…" : short;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [tx, setTx] = useState<TxState>({ status: "idle" });
  const txInFlight = useRef(false);
  const hasWallet = typeof window !== "undefined" && Boolean(injected());

  const switchNetwork = useCallback(async () => {
    const provider = injected();
    if (!provider) return;
    const hexId = `0x${activeChain.id.toString(16)}`;
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: hexId }],
      });
    } catch (error) {
      const code = (error as { code?: number }).code;
      if (code === 4902) {
        await provider.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: hexId,
              chainName: activeChain.name,
              nativeCurrency: activeChain.nativeCurrency,
              rpcUrls: [activeChain.rpcUrls.default.http[0]],
              blockExplorerUrls: [activeChain.blockExplorers.default.url],
            },
          ],
        });
      } else {
        throw error;
      }
    }
    const id = (await provider.request({ method: "eth_chainId" })) as string;
    setChainId(parseInt(id, 16));
  }, []);

  const connect = useCallback(async () => {
    const provider = injected();
    if (!provider) {
      setTx({
        status: "error",
        label: "No wallet found",
        message: "Install a browser wallet such as MetaMask, then refresh this page.",
      });
      return null;
    }
    try {
      const accounts = (await provider.request({
        method: "eth_requestAccounts",
      })) as string[];
      const account = accounts[0] ?? null;
      setAccount(account);
      let id = parseInt((await provider.request({ method: "eth_chainId" })) as string, 16);
      setChainId(id);
      if (account && id !== activeChain.id) {
        await switchNetwork();
        id = parseInt((await provider.request({ method: "eth_chainId" })) as string, 16);
        setChainId(id);
      }
      return account ? { account, chainId: id } : null;
    } catch (error) {
      setTx({ status: "error", label: "Connection failed", message: friendlyError(error) });
      return null;
    }
  }, [switchNetwork]);

  const disconnect = useCallback(() => {
    const provider = injected();
    // Best effort: some wallets can forget this site entirely, so the
    // next connect asks again instead of silently reconnecting.
    provider
      ?.request({
        method: "wallet_revokePermissions",
        params: [{ eth_accounts: {} }],
      } as never)
      .catch(() => {});
    setAccount(null);
    setChainId(null);
  }, []);

  useEffect(() => {
    const provider = injected() as
      | (EIP1193Provider & {
          on?: (e: string, h: (...a: unknown[]) => void) => void;
          removeListener?: (e: string, h: (...a: unknown[]) => void) => void;
        })
      | undefined;
    if (!provider) return;
    const onAccounts = (...args: unknown[]) => {
      const accounts = args[0] as string[];
      setAccount(accounts[0] ?? null);
    };
    const onChain = (...args: unknown[]) => {
      setChainId(parseInt(args[0] as string, 16));
    };
    provider.on?.("accountsChanged", onAccounts);
    provider.on?.("chainChanged", onChain);
    // Restore an already-authorized session without a wallet prompt.
    provider
      .request({ method: "eth_accounts" })
      .then(async (accounts) => {
        const list = accounts as string[];
        if (list[0]) {
          setAccount(list[0]);
          const id = (await provider.request({ method: "eth_chainId" })) as string;
          setChainId(parseInt(id, 16));
        }
      })
      .catch(() => {});
    return () => {
      provider.removeListener?.("accountsChanged", onAccounts);
      provider.removeListener?.("chainChanged", onChain);
    };
  }, []);

  const sendTx = useCallback(
    async (label: string, functionName: string, args: unknown[], value?: bigint) => {
      if (txInFlight.current) return false; // one wallet prompt at a time
      if (!isConfigured) {
        setTx({ status: "error", label, message: configError });
        return false;
      }
      let currentAccount = account;
      let currentChain = chainId;
      if (!currentAccount) {
        const session = await connect();
        if (!session) return false;
        currentAccount = session.account;
        currentChain = session.chainId;
      }
      if (currentChain !== activeChain.id) {
        try {
          await switchNetwork();
        } catch (error) {
          setTx({ status: "error", label, message: friendlyError(error) });
          return false;
        }
      }
      const provider = injected();
      if (!provider || !currentAccount) return false;
      const client = createWalletClient({
        account: currentAccount as `0x${string}`,
        chain: activeChain,
        transport: custom(provider),
      });
      txInFlight.current = true;
      setTx({ status: "pending", label, detail: "Checking before you sign…" });
      try {
        // Simulate first: a reverting call fails here with a plain-language
        // reason instead of costing a wallet prompt (or gas).
        await (publicClient.simulateContract as (p: unknown) => Promise<unknown>)({
          address: tipJarAddress,
          abi: tipJarAbi,
          functionName,
          args,
          value,
          account: currentAccount as `0x${string}`,
        });
        if (value && value > 0n) {
          const balance = await publicClient.getBalance({
            address: currentAccount as `0x${string}`,
          });
          if (balance < value) {
            throw new Error(
              "insufficient funds: this wallet does not hold enough USDC for that amount plus the network fee."
            );
          }
        }
        setTx({ status: "pending", label, detail: "Confirm in your wallet…" });
        const hash = await (client.writeContract as (p: unknown) => Promise<`0x${string}`>)({
          address: tipJarAddress,
          abi: tipJarAbi,
          functionName,
          args,
          value,
          account: currentAccount as `0x${string}`,
          chain: activeChain,
        });
        setTx({ status: "pending", label, detail: "Sent — waiting for Arc to confirm…" });
        const receipt = await publicClient.waitForTransactionReceipt({
          hash,
          timeout: 120_000,
        });
        if (receipt.status !== "success") throw new Error("Transaction reverted onchain.");
        setTx({ status: "success", label, hash });
        return true;
      } catch (error) {
        setTx({ status: "error", label, message: friendlyError(error) });
        return false;
      } finally {
        txInFlight.current = false;
      }
    },
    [account, chainId, connect, switchNetwork]
  );

  const value = useMemo<AppState>(
    () => ({
      account,
      chainId,
      walletReady: Boolean(account) && chainId === activeChain.id,
      hasWallet,
      tx,
      connect,
      disconnect,
      switchNetwork,
      sendTx,
      clearTx: () => setTx({ status: "idle" }),
    }),
    [account, chainId, hasWallet, tx, connect, disconnect, switchNetwork, sendTx]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
