import { BrowserProvider, Contract, getAddress, type Eip1193Provider } from "ethers";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { network } from "@/contracts/config";
import { useDeployment } from "@/hooks/queries";
import { getPermissions } from "@/services/registry";
import { publicPermissions, sameAddress, type Permissions } from "@/types/registry";
import { explainError } from "@/services/transaction-errors";

interface InjectedWallet extends Eip1193Provider {
  isMetaMask?: boolean;
  providers?: InjectedWallet[];
  on?: (event: string, listener: (...arguments_: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...arguments_: unknown[]) => void) => void;
}

export interface WalletState { account: string | null; chainId: number | null }
const emptyWallet: WalletState = { account: null, chainId: null };

function injected(): InjectedWallet | undefined {
  const ethereum = (window as Window & { ethereum?: InjectedWallet }).ethereum;
  return ethereum?.providers?.find((candidate) => candidate.isMetaMask) ?? ethereum;
}

export function sessionPermissions(wallet: WalletState, permissions?: Permissions) {
  return wallet.account && wallet.chainId === network.chainId && permissions ? permissions : publicPermissions;
}

interface WalletContextValue extends WalletState {
  roles: Permissions;
  roleLoading: boolean;
  roleError: boolean;
  connecting: boolean;
  wrongNetwork: boolean;
  error: string;
  connect: () => Promise<void>;
  disconnect: () => void;
  switchNetwork: () => Promise<void>;
  writeRegistry: () => Promise<Contract>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const { data: deployment, isError: deploymentError } = useDeployment();
  const [wallet, setWallet] = useState(emptyWallet);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);
  const pendingConnection = useRef(false);
  const version = useRef(0);

  const applySession = useCallback(async (ethereum: InjectedWallet, accounts?: string[]) => {
    const revision = ++version.current;
    const [wallets, chain] = await Promise.all([
      accounts ?? ethereum.request({ method: "eth_accounts" }) as Promise<string[]>,
      ethereum.request({ method: "eth_chainId" }),
    ]);
    if (active.current && revision === version.current) {
      setWallet({ account: wallets[0] ? getAddress(wallets[0]) : null, chainId: Number(chain) });
    }
  }, []);

  const refreshFromEvent = useCallback((accounts?: string[]) => {
    const ethereum = injected();
    if (!active.current || !ethereum) return;
    setWallet(emptyWallet);
    setError("");
    void applySession(ethereum, accounts).catch((failure) => setError(explainError(failure).message));
  }, [applySession]);

  useEffect(() => {
    const ethereum = injected();
    if (!ethereum) return;
    const accountsChanged = (...values: unknown[]) => refreshFromEvent(values[0] as string[]);
    const chainChanged = () => refreshFromEvent();
    const disconnected = () => { version.current++; setWallet(emptyWallet); };
    const focused = () => {
      if (!active.current || pendingConnection.current) return;
      void applySession(ethereum).catch((failure) => setError(explainError(failure).message));
    };
    ethereum.on?.("accountsChanged", accountsChanged);
    ethereum.on?.("chainChanged", chainChanged);
    ethereum.on?.("disconnect", disconnected);
    window.addEventListener("focus", focused);
    return () => {
      ethereum.removeListener?.("accountsChanged", accountsChanged);
      ethereum.removeListener?.("chainChanged", chainChanged);
      ethereum.removeListener?.("disconnect", disconnected);
      window.removeEventListener("focus", focused);
    };
  }, [applySession, refreshFromEvent]);

  async function connect() {
    if (pendingConnection.current) return;
    const ethereum = injected();
    if (!ethereum) {
      setError("MetaMask est indisponible. Installez l’extension dans votre navigateur pour signer.");
      return;
    }
    pendingConnection.current = true;
    setConnecting(true);
    setError("");
    try {
      const granted = await ethereum.request({ method: "eth_accounts" }) as string[];
      if (ethereum.isMetaMask && granted.length) {
        // MetaMask can silently reuse an existing site permission in eth_requestAccounts.
        await ethereum.request({ method: "wallet_requestPermissions", params: [{ eth_accounts: {} }] });
      } else {
        await ethereum.request({ method: "eth_requestAccounts" });
      }
      active.current = true;
      await applySession(ethereum);
    } catch (failure) {
      setError(explainError(failure).message);
    } finally {
      pendingConnection.current = false;
      setConnecting(false);
    }
  }

  function disconnect() {
    active.current = false;
    version.current++;
    setWallet(emptyWallet);
    setError("");
  }

  async function switchNetwork() {
    if (pendingConnection.current) return;
    const ethereum = injected();
    if (!ethereum) return;
    pendingConnection.current = true;
    setConnecting(true);
    setError("");
    try {
      const request = { method: "wallet_switchEthereumChain", params: [{ chainId: network.hexId }] };
      try {
        await ethereum.request(request);
      } catch (failure) {
        if (Number((failure as { code?: number }).code) !== 4902) throw failure;
        await ethereum.request({
          method: "wallet_addEthereumChain",
          params: [{ chainId: network.hexId, chainName: network.name, rpcUrls: [network.rpcUrl],
            nativeCurrency: { name: "Ether", symbol: network.symbol, decimals: 18 } }],
        });
        if (Number(await ethereum.request({ method: "eth_chainId" })) !== network.chainId) {
          await ethereum.request(request);
        }
      }
      await applySession(ethereum);
    } catch (failure) {
      setError(explainError(failure).message);
    } finally {
      pendingConnection.current = false;
      setConnecting(false);
    }
  }

  const eligible = !!deployment && !deploymentError && !!wallet.account && wallet.chainId === network.chainId;
  const permissions = useQuery({
    queryKey: ["registry", deployment?.deploymentBlockHash, "roles", wallet.account],
    queryFn: () => getPermissions(deployment!, wallet.account!),
    enabled: eligible,
    refetchInterval: 10000,
  });

  const writeRegistry = useCallback(async () => {
    const ethereum = injected();
    if (!deployment || deploymentError) throw new Error("Le contrat local est indisponible.");
    if (!ethereum || !active.current || !wallet.account) throw new Error("Connectez MetaMask pour signer une transaction.");
    if (pendingConnection.current) throw new Error("Terminez la demande en cours dans MetaMask avant de signer.");
    const [chain, accounts] = await Promise.all([
      ethereum.request({ method: "eth_chainId" }),
      ethereum.request({ method: "eth_accounts" }) as Promise<string[]>,
    ]);
    if (Number(chain) !== network.chainId) throw new Error("Sélectionnez Hardhat Local dans MetaMask.");
    if (!active.current || pendingConnection.current || !sameAddress(accounts[0], wallet.account)) {
      throw new Error("Le compte MetaMask a changé. Vérifiez le compte et relancez l’opération.");
    }
    const signer = await new BrowserProvider(ethereum).getSigner(wallet.account);
    return new Contract(deployment.address, deployment.abi, signer);
  }, [deployment, deploymentError, wallet.account]);

  const roles = useMemo(() => sessionPermissions(wallet, eligible && !permissions.isError ? permissions.data : undefined), [wallet, eligible, permissions.data, permissions.isError]);
  return <WalletContext.Provider value={{
    ...wallet, roles, roleLoading: eligible && permissions.isPending, roleError: eligible && permissions.isError,
    connecting, wrongNetwork: !!wallet.account && wallet.chainId !== network.chainId,
    error, connect, disconnect, switchNetwork, writeRegistry,
  }}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  const wallet = useContext(WalletContext);
  if (!wallet) throw new Error("WalletProvider absent.");
  return wallet;
}
