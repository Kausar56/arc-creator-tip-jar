import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  createWalletClient,
  custom,
  type EIP1193Provider,
  type WalletClient,
} from "viem";
import { activeChain, isDeployed, tipJarAddress } from "./lib/config";
import { tipJarAbi } from "./lib/abi";
import { publicClient } from "./lib/data";
import type { TxState } from "./lib/types";

interface AppState {
  account: string | null;
  chainId: number | null;
  walletReady: boolean; // connected AND on the Arc network
  hasWallet: boolean;
  tx: TxState;
  connect: () => Promise<void>;
  disconnect: () => void;
  switchNetwork: () => Promise<void>;
  sendTx: (label: string, functionName: string, args: unknown[], value?: bigint) => Promise<boolean>;
  clearTx: () => void;
}

const Ctx = createContext<AppState | null>(null);

function injected(): EIP1193Provider | undefined {
  return (window as unknown as { ethereum?: EIP1193Provider }).ethereum;
}

function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (/user rejected|denied/i.test(message)) return "You cancelled the request in your wallet.";
  if (/insufficient funds/i.test(message))
    return "Not enough USDC in your wallet. On Arc, USDC pays both the tip and the tiny network fee.";
  const short = message.split("\n")[0];
  return short.length > 180 ? short.slice(0, 180) + "…" : short;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<string | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [tx, setTx] = useState<TxState>({ status: "idle" });
  const hasWallet = typeof window !== "undefined" && Boolean(injected());

  const walletClient = useCallback((): WalletClient | null => {
    const provider = injected();
    if (!provider || !account) return null;
    return createWalletClient({
      account: account as `0x${string}`,
      chain: activeChain,
      transport: custom(provider),
    });
  }, [account]);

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
    setChainId(activeChain.id);
  }, []);

  const connect = useCallback(async () => {
    const provider = injected();
    if (!provider) {
      setTx({
        status: "error",
        label: "No wallet found",
        message: "Install a browser wallet such as MetaMask, then refresh this page.",
      });
      return;
    }
    try {
      const accounts = (await provider.request({
        method: "eth_requestAccounts",
      })) as string[];
      setAccount(accounts[0] ?? null);
      const id = (await provider.request({ method: "eth_chainId" })) as string;
      setChainId(parseInt(id, 16));
      if (parseInt(id, 16) !== activeChain.id) await switchNetwork();
    } catch (error) {
      setTx({ status: "error", label: "Connection failed", message: friendlyError(error) });
    }
  }, [switchNetwork]);

  const disconnect = useCallback(() => {
    setAccount(null);
    setChainId(null);
  }, []);

  useEffect(() => {
    const provider = injected() as
      | (EIP1193Provider & { on?: (e: string, h: (...a: unknown[]) => void) => void })
      | undefined;
    if (!provider?.on) return;
    provider.on("accountsChanged", (...args: unknown[]) => {
      const accounts = args[0] as string[];
      setAccount(accounts[0] ?? null);
    });
    provider.on("chainChanged", (...args: unknown[]) => {
      setChainId(parseInt(args[0] as string, 16));
    });
  }, []);

  const sendTx = useCallback(
    async (label: string, functionName: string, args: unknown[], value?: bigint) => {
      if (!isDeployed) {
        setTx({
          status: "error",
          label: "Preview mode",
          message: "The contract is not deployed yet, so no transaction was sent.",
        });
        return false;
      }
      const client = walletClient();
      if (!client || !account) {
        await connect();
        return false;
      }
      if (chainId !== activeChain.id) {
        try {
          await switchNetwork();
        } catch (error) {
          setTx({ status: "error", label, message: friendlyError(error) });
          return false;
        }
      }
      setTx({ status: "pending", label });
      try {
        const hash = await (client.writeContract as (p: unknown) => Promise<`0x${string}`>)({
          address: tipJarAddress,
          abi: tipJarAbi,
          functionName,
          args,
          value,
          account: account as `0x${string}`,
          chain: activeChain,
        });
        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== "success") throw new Error("Transaction reverted onchain.");
        setTx({ status: "success", label, hash });
        return true;
      } catch (error) {
        setTx({ status: "error", label, message: friendlyError(error) });
        return false;
      }
    },
    [account, chainId, connect, switchNetwork, walletClient]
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
