import type { ReactNode } from "react";
import { LockKeyhole, type LucideIcon } from "lucide-react";
import { Alert, EmptyState, Loading, QueryError } from "@/components/ui/states";
import { Button } from "@/components/ui/button";
import { useWallet } from "@/features/wallet/WalletProvider";
import { useDeployment } from "@/hooks/queries";
import type { Permissions } from "@/types/registry";

export function WorkspaceGate({ role, children }: { role?: keyof Permissions; children: ReactNode }) {
  const wallet = useWallet();
  const deployment = useDeployment();
  if (!wallet.account) return <section className="panel"><EmptyState icon={LockKeyhole} title="Portefeuille requis" description="Connectez votre session MetaMask pour accéder à cet espace."><Button disabled={wallet.connecting} onClick={() => void wallet.connect()}>Connecter MetaMask</Button></EmptyState></section>;
  if (wallet.wrongNetwork) return <Alert tone="warning">Sélectionnez Hardhat Local pour accéder à cet espace.</Alert>;
  if (!deployment.isSuccess) return <ChainGate />;
  if (role && wallet.roleLoading) return <Loading label="Vérification des rôles…" />;
  if (role && wallet.roleError) return <Alert tone="error">Lecture des permissions impossible. Vérifiez le réseau local.</Alert>;
  if (role && !wallet.roles[role]) return <section className="panel"><EmptyState icon={LockKeyhole} title="Accès réservé" description="Le contrat ne reconnaît aucun rôle requis pour ce compte." /></section>;
  return children;
}

export function ChainGate({ children }: { children?: ReactNode }) {
  const deployment = useDeployment();
  if (deployment.isError) return <section className="panel"><EmptyState title="Registre indisponible" description="Le contrat local doit être déployé pour consulter les données." /></section>;
  if (deployment.isPending) return <Loading label="Vérification du contrat local…" />;
  return children ?? null;
}

export function QueryContent<T>({ query, children }: {
  query: { data?: T; error: Error | null; isPending: boolean; isError: boolean }; children: (data: T) => ReactNode;
}) {
  if (query.isError && query.error) return <QueryError error={query.error} />;
  if (query.isPending || query.data === undefined) return <Loading />;
  return children(query.data);
}

export interface Metric { label: string; value: number | string; icon: LucideIcon; tone?: string }
export function Metrics({ items }: { items: Metric[] }) {
  return <div className="metric-grid">{items.map(({ label, value, icon: Icon, tone }) => <div className="metric panel" key={label}>
    <span className={"metric-icon " + (tone ?? "metric-blue")}><Icon size={19} /></span>
    <div><p>{label}</p><strong>{value}</strong></div>
  </div>)}</div>;
}
