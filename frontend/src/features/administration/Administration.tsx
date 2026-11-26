import { getAddress, isAddress, ZeroAddress } from "ethers";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Shield, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, CopyValue, EmptyState } from "@/components/ui/states";
import { QueryContent, WorkspaceGate } from "@/components/workspace";
import { PageHeader } from "@/components/layout";
import { roleIds } from "@/contracts/config";
import { useDeployment, useTeams } from "@/hooks/queries";
import { getPermissions } from "@/services/registry";
import { useTransaction } from "@/features/wallet/TransactionProvider";
import { byteLength, fields } from "@/types/registry";

const roleTitles = { admin: "Administration", municipality: "Municipalité", team: "Équipe technique" };
type Role = keyof typeof roleIds;
interface Proposal { title: string; target: string; method: string; args: unknown[]; description: string }
const validWallet = (value: string) => isAddress(value.trim()) && getAddress(value.trim()) !== ZeroAddress;

function AdminContent() {
  const { data: deployment } = useDeployment();
  const teams = useTeams();
  const transaction = useTransaction();
  const [teamWallet, setTeamWallet] = useState("");
  const [teamName, setTeamName] = useState("");
  const [wallet, setWallet] = useState("");
  const [checkedWallet, setCheckedWallet] = useState("");
  const [role, setRole] = useState<Role>("municipality");
  const [operation, setOperation] = useState<"grantRole" | "revokeRole">("grantRole");
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [teamError, setTeamError] = useState("");
  const [roleError, setRoleError] = useState("");
  const [error, setError] = useState("");
  const access = useQuery({
    queryKey: ["registry", deployment?.deploymentBlockHash, "roles", checkedWallet],
    queryFn: () => getPermissions(deployment!, checkedWallet),
    enabled: !!deployment && !!checkedWallet,
  });

  function registerTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validWallet(teamWallet) || !teamName.trim() || byteLength(teamName.trim()) > fields.label) {
      setTeamError("Saisissez une adresse non nulle et un nom de 64 octets UTF-8 au maximum.");
      return;
    }
    const target = getAddress(teamWallet.trim());
    setTeamError(""); setError("");
    setProposal({ title: "Enregistrer l’équipe", method: "registerTeam", target, args: [target, teamName.trim()],
      description: teamName.trim() + " recevra le rôle Équipe technique après confirmation." });
  }

  function submitRole() {
    if (!validWallet(wallet)) { setRoleError("Saisissez une adresse Ethereum non nulle."); return; }
    const target = getAddress(wallet.trim());
    const title = operation === "grantRole" ? "Attribuer le rôle" : "Révoquer le rôle";
    setRoleError(""); setError("");
    setProposal({ title, target, method: operation, args: [roleIds[role], target], description: "Rôle concerné · " + roleTitles[role] });
  }

  async function confirm() {
    if (!proposal) return;
    const result = await transaction.run(proposal.title, proposal);
    if (result.ok) {
      if (proposal.method === "registerTeam") { setTeamName(""); setTeamWallet(""); }
      else setCheckedWallet(proposal.target);
      setProposal(null);
    } else setError(result.message);
  }

  return <>
    <div className="split-grid">
      <form className="panel form-panel" onSubmit={registerTeam} noValidate>
        <div className="form-heading"><span className="shortcut-icon"><UsersRound size={19} /></span><div><h2>Enregistrer une équipe</h2><p>Associez un nom fictif à un portefeuille.</p></div></div>
        <label>Nom de l’équipe<input value={teamName} maxLength={64} onChange={(event) => setTeamName(event.target.value)} placeholder="Équipe Éclairage" /></label>
        <label>Adresse de l’équipe<input value={teamWallet} onChange={(event) => setTeamWallet(event.target.value)} placeholder="0x…" spellCheck={false} /></label>
        {teamError && <Alert tone="error">{teamError}</Alert>}
        <Button type="submit" disabled={transaction.busy}>Enregistrer l’équipe</Button>
      </form>
      <section className="panel form-panel">
        <div className="form-heading"><span className="shortcut-icon"><Shield size={19} /></span><div><h2>Permissions d’un portefeuille</h2><p>Consultez, attribuez ou révoquez un rôle.</p></div></div>
        <label>Adresse du portefeuille<input data-role-wallet value={wallet} onChange={(event) => { setWallet(event.target.value); setRoleError(""); setCheckedWallet(""); }} placeholder="0x…" spellCheck={false} /></label>
        <div className="form-pair">
          <label>Rôle<select aria-label="Rôle" value={role} onChange={(event) => setRole(event.target.value as Role)}>{Object.entries(roleTitles).map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>
          <label>Opération<select aria-label="Opération" value={operation} onChange={(event) => setOperation(event.target.value as typeof operation)}><option value="grantRole">Attribuer</option><option value="revokeRole">Révoquer</option></select></label>
        </div>
        {roleError && <Alert tone="error">{roleError}</Alert>}
        {checkedWallet && <QueryContent query={access}>{(roles) => <p className="role-summary">{Object.entries(roles).filter(([, active]) => active).map(([key]) => roleTitles[key as Role]).join(" · ") || "Aucun rôle privilégié"}</p>}</QueryContent>}
        <div className="form-actions"><Button onClick={submitRole} disabled={transaction.busy}>Vérifier l’opération</Button><Button variant="outline" onClick={() => {
          if (!validWallet(wallet)) { setRoleError("Saisissez une adresse Ethereum non nulle."); return; }
          const address = getAddress(wallet.trim());
          if (address === checkedWallet) void access.refetch();
          else setCheckedWallet(address);
        }}>Consulter les rôles</Button></div>
      </section>
    </div>
    <section className="panel"><div className="panel-heading"><div><h2>Équipes enregistrées</h2><p>Le statut provient du rôle actif dans le contrat.</p></div></div>
      <QueryContent query={teams}>{(rows) => rows.length ? <div className="table-scroll"><table>
        <thead><tr><th>Équipe</th><th>Portefeuille</th><th>Statut du rôle</th><th>Permissions</th></tr></thead>
        <tbody>{rows.map((team) => <tr key={team.wallet}><td className="table-title">{team.name}</td><td><CopyValue value={team.wallet} label="Copier l’adresse de l’équipe" /></td>
          <td><span className={"badge " + (team.active ? "status-3" : "status-4")}>{team.active ? "Actif" : "Révoqué"}</span></td>
          <td><Button variant="outline" size="sm" onClick={() => {
            setWallet(team.wallet); setCheckedWallet(team.wallet); setRole("team"); setOperation(team.active ? "revokeRole" : "grantRole"); setRoleError("");
            document.querySelector<HTMLInputElement>("input[data-role-wallet]")?.focus();
          }}>Sélectionner</Button></td></tr>)}</tbody>
      </table></div> : <EmptyState title="Aucune équipe enregistrée" />}</QueryContent>
    </section>
    {proposal && <Dialog open={true} onOpenChange={(open) => { if (!open) setProposal(null); }} title={proposal.title} description={proposal.description} busy={transaction.busy}>
      <div className="role-summary"><CopyValue value={proposal.target} label="Copier le portefeuille" full /></div>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="dialog-actions"><Button variant="outline" disabled={transaction.busy} onClick={() => setProposal(null)}>Annuler</Button>
        <Button disabled={transaction.busy} onClick={() => void confirm()}>Confirmer dans MetaMask</Button></div>
    </Dialog>}
  </>;
}

export function Administration() {
  return <><PageHeader title="Administration" description="Gérez les équipes et les autorisations du registre sur la blockchain." />
    <WorkspaceGate role="admin"><AdminContent /></WorkspaceGate></>;
}
