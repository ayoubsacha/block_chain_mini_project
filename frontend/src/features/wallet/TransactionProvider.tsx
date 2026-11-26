import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { isError, ContractTransactionReceipt, type Contract, type ContractTransactionResponse } from "ethers";
import { useQueryClient } from "@tanstack/react-query";
import { useWallet } from "./WalletProvider";
import { explainError } from "@/services/transaction-errors";

export type Phase = "preparing" | "awaiting" | "submitted" | "confirming" | "confirmed" | "rejected" | "failed";
export interface TransactionState { phase: Phase; label: string; hash?: string; error?: string }
type RegistryCall = { method: string; args: unknown[] };
type TransactionResult = { ok: true; receipt: ContractTransactionReceipt; contract: Contract } |
  { ok: false; phase: "rejected" | "failed"; message: string; hash?: string };
const phaseLabels: Record<Phase, string> = {
  preparing: "Préparation", awaiting: "Confirmation MetaMask requise", submitted: "Transaction envoyée",
  confirming: "Confirmation en cours", confirmed: "Transaction confirmée", rejected: "Demande annulée", failed: "Transaction en échec",
};

interface TransactionContextValue {
  state: TransactionState | null;
  busy: boolean;
  dismiss: () => void;
  run: (label: string, call: RegistryCall, gasLimit?: bigint) => Promise<TransactionResult>;
}

const TransactionContext = createContext<TransactionContextValue | null>(null);

export function TransactionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { writeRegistry } = useWallet();
  const [state, setState] = useState<TransactionState | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const currentWrite = useRef(writeRegistry);
  currentWrite.current = writeRegistry;

  useEffect(() => {
    if (state?.phase !== "confirmed") return;
    const timer = setTimeout(() => setState((current) => current === state ? null : current), 8000);
    return () => clearTimeout(timer);
  }, [state]);

  async function run(label: string, call: RegistryCall, gasLimit?: bigint): Promise<TransactionResult> {
    if (pending.current) return { ok: false, phase: "failed", message: "Une transaction est déjà en cours." };
    pending.current = true;
    setBusy(true);
    let contract: Contract | undefined;
    let hash: string | undefined;
    try {
      setState({ phase: "preparing", label });
      contract = await currentWrite.current();
      const method = contract.getFunction(call.method);
      const gas = gasLimit ?? await method.estimateGas(...call.args) * 120n / 100n;
      setState({ phase: "awaiting", label });
      const response = await method(...call.args, { gasLimit: gas }) as ContractTransactionResponse;
      hash = response.hash;
      setState({ phase: "submitted", label, hash });
      await new Promise((resolve) => setTimeout(resolve, 120));
      setState({ phase: "confirming", label, hash });
      let receipt: ContractTransactionReceipt | null;
      try {
        receipt = await response.wait(1, 120_000);
      } catch (failure) {
        if (!isError(failure, "TRANSACTION_REPLACED")) throw failure;
        hash = failure.replacement.hash;
        if (failure.cancelled || failure.replacement.data !== response.data || failure.replacement.to !== response.to) {
          setState({ phase: "rejected", label, hash, error: "La transaction initiale a été remplacée." });
          return { ok: false, phase: "rejected", hash, message: "La transaction initiale a été remplacée." };
        }
        receipt = new ContractTransactionReceipt(contract.interface, contract.runner!.provider!, failure.receipt);
      }
      if (!receipt || receipt.status !== 1) throw new Error("La transaction n’a pas été confirmée avec succès.");
      setState({ phase: "confirmed", label, hash: receipt.hash });
      void queryClient.invalidateQueries({ queryKey: ["registry"] });
      return { ok: true, receipt, contract };
    } catch (failure) {
      const { rejected, message } = explainError(failure, contract?.interface);
      const phase = rejected ? "rejected" : "failed";
      setState({ phase, label, hash, error: message });
      return { ok: false, phase, hash, message };
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <TransactionContext.Provider value={{ state, busy, run, dismiss: () => { if (!pending.current) setState(null); } }}>
    {children}
  </TransactionContext.Provider>;
}

export function useTransaction() {
  const transaction = useContext(TransactionContext);
  if (!transaction) throw new Error("TransactionProvider absent.");
  return transaction;
}

export function TransactionFeedback() {
  const { state, busy, dismiss } = useTransaction();
  if (!state) return null;
  return <aside className={"tx-feedback " + state.phase} role={state.error ? "alert" : "status"}>
    {busy && <span className="spinner" aria-hidden="true" />}
    <div><strong>{phaseLabels[state.phase]}</strong><p>{state.error || state.label}</p>
      {state.hash && <code title={state.hash}>{state.hash.slice(0, 14)}…{state.hash.slice(-8)}</code>}</div>
    {!busy && <button type="button" className="icon-btn" onClick={dismiss} aria-label="Fermer la notification">×</button>}
  </aside>;
}
