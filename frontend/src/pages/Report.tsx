import { zodResolver } from "@hookform/resolvers/zod";
import { ClipboardPlus, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link } from "react-router";
import { PageHeader } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, CopyValue } from "@/components/ui/states";
import { WorkspaceGate } from "@/components/workspace";
import { useTransaction } from "@/features/wallet/TransactionProvider";
import { categories, issueLabel, priorities } from "@/types/registry";
import { issueFormSchema, type IssueFormValues } from "@/features/issues/validation";
import { provider } from "@/services/registry";
import { explainError } from "@/services/transaction-errors";

function ReportForm() {
  const [preview, setPreview] = useState<IssueFormValues | null>(null);
  const [confirmation, setConfirmation] = useState<{ id: bigint; hash: string } | null>(null);
  const [error, setError] = useState("");
  const [preparing, setPreparing] = useState(false);
  const transaction = useTransaction();
  const { register, handleSubmit, reset, formState: { errors } } = useForm<IssueFormValues>({
    resolver: zodResolver(issueFormSchema), defaultValues: { issueType: "", location: "", description: "", priority: "1" },
  });

  async function submit() {
    if (!preview || preparing || transaction.busy) return;
    setPreparing(true);
    setError("");
    try {
      const block = await provider.getBlock("latest");
      if (!block) throw new Error("Impossible de lire l’heure du réseau local.");
      const receipt = await transaction.run("Création d’un signalement", {
        method: "createIssue",
        args: [{ ...preview, issueType: Number(preview.issueType), priority: Number(preview.priority), reportDate: block.timestamp }],
      });
      if (!receipt.ok) { setError(receipt.message); return; }
      const event = receipt.receipt.logs
        .filter((log) => log.address.toLowerCase() === String(receipt.contract.target).toLowerCase())
        .map((log) => receipt.contract.interface.parseLog(log)).find((entry) => entry?.name === "IssueCreated");
      if (!event) {
        setPreview(null);
        setError("Transaction confirmée. L’identifiant doit être vérifié dans le registre public.");
        return;
      }
      setConfirmation({ id: event.args.issueId, hash: receipt.receipt.hash });
      setPreview(null);
      reset();
    } catch (failure) {
      setError(explainError(failure).message);
    } finally {
      setPreparing(false);
    }
  }

  if (confirmation) return <section className="panel result-panel">
    <Alert tone="success">Signalement confirmé sur Hardhat Local.</Alert>
    <h2>{issueLabel({ id: confirmation.id, externalIssueId: "" })}</h2>
    <CopyValue value={confirmation.hash} label="Copier le hash de création" />
    <div className="form-actions"><Button asChild><Link to={"/signalements/" + confirmation.id}>Ouvrir le signalement</Link></Button>
      <Button variant="outline" onClick={() => setConfirmation(null)}>Nouvelle déclaration</Button></div>
  </section>;

  return <div className="form-layout">
    <form className="panel form-panel" onSubmit={handleSubmit((data) => { setError(""); setPreview(data); })} noValidate>
      <div className="form-heading"><span className="shortcut-icon"><ClipboardPlus size={20} /></span><div><h2>Détails du problème</h2><p>Tous les champs sont requis.</p></div></div>
      {error && !preview && <Alert tone="error">{error}</Alert>}
      <div className="form-pair">
        <label>Catégorie<select aria-invalid={!!errors.issueType} {...register("issueType")}><option value="">Choisir une catégorie</option>{categories.map((entry, index) => <option key={entry} value={index}>{entry}</option>)}</select>
          {errors.issueType && <small className="field-error" role="alert">{errors.issueType.message}</small>}</label>
        <label>Priorité<select aria-invalid={!!errors.priority} {...register("priority")}>{priorities.map((entry, index) => <option key={entry} value={index}>{entry}</option>)}</select></label>
      </div>
      <label>Localisation<input placeholder="Ex. Place des Amandiers" maxLength={120} aria-invalid={!!errors.location} {...register("location")} />
        {errors.location && <small className="field-error" role="alert">{errors.location.message}</small>}</label>
      <label>Description<textarea placeholder="Décrivez le problème et précisez son emplacement." rows={6} maxLength={600} aria-invalid={!!errors.description} {...register("description")} />
        {errors.description && <small className="field-error" role="alert">{errors.description.message}</small>}</label>
      <div className="form-actions"><Button type="submit" disabled={transaction.busy}>Vérifier avant l’envoi</Button><Button asChild variant="ghost"><Link to="/signalements">Annuler</Link></Button></div>
    </form>
    <aside className="panel guide-panel"><span className="shortcut-icon"><ShieldCheck size={20} /></span><h2>Publication sur le registre</h2><p>Le dossier et votre adresse publique seront consultables. Saisissez uniquement des informations relatives au lieu et au problème.</p><ul><li>La date est calculée selon l’heure du réseau local.</li><li>MetaMask demande votre signature avant l’inscription.</li><li>L’identifiant est disponible après confirmation.</li></ul></aside>
    <Dialog open={!!preview} onOpenChange={(open) => { if (!open) setPreview(null); }} title="Confirmer le signalement" description="Vérifiez les informations avant de signer dans MetaMask." busy={transaction.busy || preparing}>
      {preview && <dl className="detail-grid"><div><dt>Catégorie</dt><dd>{categories[Number(preview.issueType)]}</dd></div><div><dt>Priorité</dt><dd>{priorities[Number(preview.priority)]}</dd></div><div><dt>Lieu</dt><dd>{preview.location}</dd></div><div className="span-2"><dt>Description</dt><dd>{preview.description}</dd></div></dl>}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="dialog-actions"><Button variant="outline" disabled={transaction.busy || preparing} onClick={() => setPreview(null)}>Modifier</Button><Button disabled={transaction.busy || preparing} onClick={() => void submit()}>{preparing || transaction.busy ? "Transaction en cours…" : "Signer dans MetaMask"}</Button></div>
    </Dialog>
  </div>;
}

export function Report() {
  return <><PageHeader title="Nouveau signalement" description="Déclarez un problème dans l’espace public." /><WorkspaceGate><ReportForm /></WorkspaceGate></>;
}
