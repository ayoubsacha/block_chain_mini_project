import { ClipboardCheck, MessageSquarePlus, Play, UserPlus, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, Loading } from "@/components/ui/states";
import { useTeams } from "@/hooks/queries";
import { useWallet } from "@/features/wallet/WalletProvider";
import { useTransaction } from "@/features/wallet/TransactionProvider";
import { byteLength, fields, issueLabel, Status, type Issue, type Team } from "@/types/registry";
import { availableOperations, type IssueOperation } from "./permissions";

const labels: Record<IssueOperation, { title: string; icon: LucideIcon; status?: Status }> = {
  assign: { title: "Affecter une équipe", icon: UserPlus },
  start: { title: "Démarrer l’intervention", icon: Play, status: Status.InProgress },
  resolve: { title: "Résoudre le dossier", icon: ClipboardCheck, status: Status.Resolved },
  close: { title: "Clôturer le dossier", icon: ClipboardCheck, status: Status.Closed },
  comment: { title: "Ajouter un commentaire", icon: MessageSquarePlus },
};

export function IssueActions({ issue }: { issue: Issue }) {
  const wallet = useWallet();
  const { data: teams, isError } = useTeams();
  const transaction = useTransaction();
  const [operation, setOperation] = useState<IssueOperation | null>(null);
  const [team, setTeam] = useState("");
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const available = availableOperations(issue, wallet.account, wallet.roles);
  const activeTeams = teams?.filter((entry) => entry.active) ?? [];
  const selected = operation ? labels[operation] : null;
  const noteRequired = operation === "resolve" || operation === "close" || operation === "comment";

  async function confirm() {
    if (!operation || !selected || !available.includes(operation)) return;
    const note = comment.trim();
    if (operation === "assign" && !activeTeams.some((entry) => entry.wallet === team)) {
      setError("Sélectionnez une équipe active."); return;
    }
    if ((noteRequired && !note) || byteLength(note) > fields.comment) {
      setError("Le commentaire requis doit contenir au maximum 400 octets UTF-8."); return;
    }
    setError("");
    const call = operation === "assign" ? { method: "assignTeam", args: [issue.id, team] } :
      operation === "comment" ? { method: "addInterventionComment", args: [issue.id, note] } :
      { method: "updateStatus", args: [issue.id, selected.status, note] };
    const result = await transaction.run(selected.title, call);
    if (result.ok) setOperation(null);
    else setError(result.message);
  }

  if (!available.length && !operation) return null;
  return <>
    <section className="panel action-panel"><div><h2>Actions disponibles</h2><p>Signez chaque opération avec le portefeuille autorisé.</p></div>
      <div className="action-buttons">{available.map((item, index) => {
        const { title, icon: Icon } = labels[item];
        return <Button key={item} variant={index === 0 && item !== "comment" ? "default" : "outline"} disabled={transaction.busy} onClick={() => {
          setError(""); setTeam(""); setComment(""); setOperation(item);
        }}><Icon size={17} />{title}</Button>;
      })}</div>
    </section>
    {selected && <Dialog open={true} onOpenChange={(open) => { if (!open) setOperation(null); }} title={selected.title}
      description={"Dossier " + issueLabel(issue) + ". Une confirmation MetaMask est requise."} busy={transaction.busy}>
      <form className="dialog-form" onSubmit={(event) => { event.preventDefault(); void confirm(); }}>
        {operation === "assign" ? <label>Équipe technique
          {isError ? <Alert tone="error">Lecture des équipes impossible.</Alert> : !teams ? <Loading label="Chargement des équipes…" /> :
            <select value={team} required onChange={(event) => setTeam(event.target.value)}>
              <option value="">{activeTeams.length ? "Choisir une équipe active" : "Aucune équipe active"}</option>
              {activeTeams.map((entry: Team) => <option key={entry.wallet} value={entry.wallet}>{entry.name} ({entry.wallet.slice(0, 8)}…)</option>)}
            </select>}
          {issue.suggestedTeamLabel && <small>Suggestion du fichier source · {issue.suggestedTeamLabel}</small>}
        </label> : <label>Commentaire {noteRequired ? "requis" : "(facultatif)"}
          <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={4} maxLength={fields.comment} required={noteRequired} />
          <small>{byteLength(comment)} / {fields.comment} octets UTF-8</small></label>}
        {!available.includes(operation!) && <Alert tone="warning">Ce dossier ou vos permissions ont changé.</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="dialog-actions"><Button variant="outline" onClick={() => setOperation(null)} disabled={transaction.busy}>Annuler</Button>
          <Button type="submit" disabled={transaction.busy || !available.includes(operation!) || (operation === "assign" && !team)}>{transaction.busy ? "Transaction en cours…" : "Confirmer dans MetaMask"}</Button></div>
      </form>
    </Dialog>}
  </>;
}
