import { CheckCircle2, FileDown, FileSpreadsheet, Search, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { PageHeader } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Alert, CopyValue, EmptyState, Loading } from "@/components/ui/states";
import { WorkspaceGate } from "@/components/workspace";
import { Pagination } from "@/features/issues/IssueTable";
import { TransactionDialog } from "@/features/audit/AuditViews";
import { useWallet } from "@/features/wallet/WalletProvider";
import { useTransaction } from "@/features/wallet/TransactionProvider";
import { useDeployment } from "@/hooks/queries";
import { existingExternalIds, provider } from "@/services/registry";
import { explainError } from "@/services/transaction-errors";
import { sameAddress } from "@/types/registry";
import { maxFileSize, withBlockchainDuplicates, type PreviewRow } from "./validation";
import { planBatches, type Batch, type BatchResult } from "./batches";

const stepLabels = ["Choisir le fichier", "Valider et sélectionner", "Confirmer l’import", "Consulter les résultats"];
const identifier = (row: PreviewRow) => row.data?.externalIssueId ?? row.raw.issueId;
const canSelect = (row: PreviewRow) => !!row.data && !row.alreadyRegistered;

async function parseFile(file: File, timestamp: number) {
  const bytes = await file.arrayBuffer();
  return new Promise<PreviewRow[]>((resolve, reject) => {
    const worker = new Worker(new URL("./parser.worker.ts", import.meta.url), { type: "module" });
    const finish = () => { clearTimeout(timeout); worker.terminate(); };
    const timeout = setTimeout(() => { finish(); reject(new Error("La lecture du fichier a dépassé le délai autorisé.")); }, 12000);
    worker.onmessage = ({ data }: MessageEvent<{ rows?: PreviewRow[]; error?: string }>) => {
      finish();
      if (data.rows) resolve(data.rows);
      else reject(new Error(data.error || "Lecture du fichier impossible."));
    };
    worker.onerror = () => { finish(); reject(new Error("Le lecteur de fichier a échoué.")); };
    worker.postMessage({ bytes, name: file.name, timestamp }, [bytes]);
  });
}

function ImportPreview({ rows, selected, setSelected, disabled }: {
  rows: PreviewRow[]; selected: Set<number>; setSelected: (set: Set<number>) => void; disabled: boolean;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  const valid = rows.filter(canSelect);
  const ready = valid.filter((row) => selected.has(row.line)).length;
  const visible = rows.filter((row) =>
    (filter === "all" || (filter === "valid" ? canSelect(row) : !canSelect(row))) &&
    [identifier(row), row.raw.location, row.raw.issueType].some((value) => value.toLowerCase().includes(search.toLowerCase().trim())),
  );
  const pageSize = 8;
  const current = Math.min(page, Math.max(0, Math.ceil(visible.length / pageSize) - 1));
  return <section className="panel">
    <div className="panel-heading"><div><h2>Aperçu et validation</h2><p>{rows.length} {rows.length === 1 ? "ligne" : "lignes"} · {valid.length} {valid.length === 1 ? "valide" : "valides"} · {rows.length - valid.length} {rows.length - valid.length === 1 ? "invalide" : "invalides"} · {ready} {ready === 1 ? "sélectionnée" : "sélectionnées"}</p></div>
      <Button variant="outline" size="sm" disabled={disabled || !valid.length} onClick={() => setSelected(ready === valid.length ? new Set() : new Set(valid.map((row) => row.line)))}>
        {valid.length > 0 && ready === valid.length ? "Tout désélectionner" : "Sélectionner les lignes valides"}</Button>
    </div>
    <div className="filterbar">
      <label className="search-field"><Search size={17} /><input aria-label="Rechercher dans le fichier" placeholder="Identifiant, lieu ou catégorie" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></label>
      <select aria-label="Filtrer la validation" value={filter} onChange={(event) => { setFilter(event.target.value); setPage(0); }}>
        <option value="all">Toutes les lignes</option><option value="valid">Valides</option><option value="invalid">Invalides</option>
      </select>
    </div>
    {visible.length ? <div className="table-scroll"><table className="import-table">
      <thead><tr><th>Sélection</th><th>Ligne</th><th>Identifiant</th><th>Catégorie / Lieu</th><th>Description</th><th>Date source</th><th>Priorité</th><th>Déclarant / Équipe suggérée</th><th>Statut source</th><th>Validation</th></tr></thead>
      <tbody>{visible.slice(current * pageSize, (current + 1) * pageSize).map((row) => <tr key={row.line}>
        <td><input type="checkbox" aria-label={"Sélectionner la ligne " + row.line} checked={canSelect(row) && selected.has(row.line)} disabled={disabled || !canSelect(row)}
          onChange={(event) => { const updated = new Set(selected); if (event.target.checked) updated.add(row.line); else updated.delete(row.line); setSelected(updated); }} /></td>
        <td>{row.line}</td><td className="nowrap">{identifier(row) || "—"}</td>
        <td><span className="table-title">{row.raw.issueType || "—"}</span><span className="muted">{row.raw.location || "—"}</span></td>
        <td>{row.raw.description || "—"}</td><td className="nowrap">{row.parsedDate !== null ? new Date(row.parsedDate * 1000).toISOString().slice(0, 10) : row.raw.reportDate || "—"}</td><td className="nowrap">{row.raw.priority || "—"}</td>
        <td>{row.raw.reportedBy || "—"}<br /><span className="muted">{row.raw.assignedTo || "—"}</span></td><td>{row.raw.status || "—"}</td>
        <td>{canSelect(row) ? <span className="badge status-3"><CheckCircle2 size={13} />Valide</span> : <ul className="validation-errors">
          {[...row.errors, ...(row.alreadyRegistered ? ["Identifiant déjà enregistré sur la blockchain."] : [])].map((error) => <li key={error}>{error}</li>)}</ul>}</td>
      </tr>)}</tbody>
    </table></div> : <EmptyState title="Aucune ligne correspondant aux filtres" />}
    <Pagination page={current} size={pageSize} count={visible.length} onChange={setPage} />
  </section>;
}

function ImportWizard() {
  const { data: deployment } = useDeployment();
  const wallet = useWallet();
  const currentWallet = useRef(wallet.account);
  currentWallet.current = wallet.account;
  const transaction = useTransaction();
  const fileInput = useRef<HTMLInputElement>(null);
  const working = useRef(false);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [selected, setSelected] = useState(new Set<number>());
  const [results, setResults] = useState<BatchResult[]>([]);
  const [remaining, setRemaining] = useState<PreviewRow[]>([]);
  const [plan, setPlan] = useState<Batch[] | null>(null);
  const [plannedWallet, setPlannedWallet] = useState<string | null>(null);
  const [work, setWork] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [hash, setHash] = useState<string | null>(null);
  const [resultsOpen, setResultsOpen] = useState(false);
  const stage = plan ? 2 : resultsOpen ? 3 : rows.length ? 1 : 0;

  const currentDeployment = useRef(deployment?.deploymentBlockHash);
  currentDeployment.current = deployment?.deploymentBlockHash;
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  function reset() {
    setFileName(""); setRows([]); setSelected(new Set()); setPlan(null); setResults([]); setRemaining([]); setResultsOpen(false); setError("");
    if (fileInput.current) fileInput.current.value = "";
  }

  async function check(rowsToCheck: PreviewRow[]) {
    if (!deployment) throw new Error("Contrat local indisponible.");
    const existing = await existingExternalIds(deployment, rowsToCheck.flatMap((row) => row.data ? [row.data.externalIssueId] : []));
    return withBlockchainDuplicates(rowsToCheck, existing);
  }

  async function upload(file?: File) {
    if (!file || working.current) return;
    reset();
    if (!/\.(xlsx|csv)$/i.test(file.name) || !file.size || file.size > maxFileSize) {
      setError("Choisissez un fichier .xlsx ou .csv non vide de 2 Mio au maximum."); return;
    }
    working.current = true;
    setFileName(file.name);
    setWork("Lecture et vérification des identifiants…");
    try {
      const block = await provider.getBlock("latest");
      if (!block) throw new Error("Horodatage RPC indisponible.");
      const parsed = await parseFile(file, block.timestamp);
      setRows(await check(parsed));
    } catch (failure) {
      setError(explainError(failure).message);
    } finally {
      working.current = false;
      setWork("");
    }
  }

  async function prepare(records: PreviewRow[]) {
    if (working.current || !records.length || transaction.busy) return;
    working.current = true;
    setWork("Vérification du registre et estimation du gaz…");
    setError("");
    try {
      const checked = await check(records);
      const duplicates = checked.filter((row) => row.alreadyRegistered);
      const available = checked.filter(canSelect);
      const knownConfirmed = new Set(results.filter((entry) => entry.phase === "confirmed").flatMap((entry) => entry.rows.map(identifier)));
      if (duplicates.length) {
        const ids = new Set(duplicates.map((row) => row.line));
        setRows((previous) => previous.map((row) => ids.has(row.line) ? { ...row, alreadyRegistered: true } : row));
        setSelected((previous) => new Set([...previous].filter((line) => !ids.has(line))));
        const duplicateRows = duplicates.filter((row) => !knownConfirmed.has(identifier(row)));
        if (resultsOpen && duplicateRows.length) {
          setResults((previous) => [...previous, { rows: duplicateRows, phase: "duplicate", message: "Déjà présents dans le registre lors de la revérification." }]);
        }
      }
      setRemaining(available);
      if (!available.length) { setError("Aucune ligne sélectionnée ne reste disponible à l’import."); return; }
      const [contract, block] = await Promise.all([wallet.writeRegistry(), provider.getBlock("latest")]);
      if (!block) throw new Error("Budget de gaz RPC indisponible.");
      setPlan(await planBatches(available, contract, block.gasLimit));
      setPlannedWallet(wallet.account);
    } catch (failure) {
      setError(explainError(failure).message);
    } finally {
      working.current = false; setWork("");
    }
  }

  async function execute() {
    if (!plan || working.current || transaction.busy || !deployment) return;
    const batches = plan;
    const pending = new Map(batches.flatMap((batch) => batch.rows).map((row) => [row.line, row]));
    working.current = true;
    setWork("Confirmation des lots sur Hardhat Local…");
    setResultsOpen(true);
    setError("");
    try {
      for (const batch of batches) {
        if (!mounted.current) break;
        if (!sameAddress(plannedWallet, currentWallet.current) || currentDeployment.current !== deployment.deploymentBlockHash) {
          throw new Error("Le portefeuille ou le déploiement a changé. Revalidez les lignes restantes.");
        }
        const checked = await check(batch.rows);
        const duplicates = checked.filter((row) => row.alreadyRegistered);
        if (duplicates.length > 0) {
          for (const row of duplicates) pending.delete(row.line);
          setResults((previous) => [...previous, { rows: duplicates, phase: "duplicate", message: "Ces identifiants ont été inscrits depuis la prévisualisation." }]);
        }
        const toSend = checked.filter(canSelect);
        if (!toSend.length) continue;
        if (!mounted.current) break;
        if (!sameAddress(plannedWallet, currentWallet.current) || currentDeployment.current !== deployment.deploymentBlockHash) {
          throw new Error("Le portefeuille ou le déploiement a changé. Revalidez les lignes restantes.");
        }
        const result = await transaction.run("Import de " + toSend.length + " signalement(s)", {
          method: "importIssues", args: [toSend.map((row) => row.data!)],
        });
        if (result.ok) {
          for (const row of toSend) pending.delete(row.line);
          const registered = result.receipt.logs.flatMap((log) => {
            if (!sameAddress(log.address, String(result.contract.target))) return [];
            const entry = result.contract.interface.parseLog(log);
            return entry?.name === "IssueCreated" ? [{ externalId: String(entry.args.externalIssueId), id: entry.args.issueId as bigint }] : [];
          });
          setResults((previous) => [...previous, { rows: toSend, phase: "confirmed", hash: result.receipt.hash, registered,
            message: "Confirmé au bloc #" + result.receipt.blockNumber + "." }]);
        } else {
          setResults((previous) => [...previous, { rows: toSend, phase: result.phase, hash: result.hash, message: result.message }]);
          break;
        }
      }
    } catch (failure) {
      setError(explainError(failure).message);
    } finally {
      setRemaining([...pending.values()]);
      setPlan(null); setWork(""); working.current = false;
    }
  }

  return <>
    <ol className="import-steps">{stepLabels.map((label, index) => <li key={label} aria-current={stage === index ? "step" : undefined} className={stage >= index ? "achieved" : ""}><span>{index + 1}</span>{label}</li>)}</ol>
    {error && <Alert tone="error">{error}</Alert>}
    {work && <Loading label={work} />}
    {rows.length === 0 && <section className="panel upload-panel">
      <div className={"upload-target " + (dragging ? "dragging" : "")} onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); if (event.dataTransfer.files.length !== 1) { setError("Déposez un seul fichier."); return; } void upload(event.dataTransfer.files[0]); }}>
        <span className="upload-icon"><UploadCloud size={28} /></span>
        <h2>Déposer un fichier Excel ou CSV</h2><p>Une seule feuille analysée · 2 Mio et 400 lignes au maximum</p>
        <input ref={fileInput} hidden type="file" accept=".xlsx,.csv" aria-label="Fichier Excel ou CSV" onChange={(event) => {
          const file = event.target.files?.[0]; event.target.value = ""; void upload(file);
        }} />
        <Button onClick={() => fileInput.current?.click()} disabled={!!work}><FileSpreadsheet size={17} />Choisir un fichier</Button>
        {fileName && <small>{fileName}</small>}
      </div>
      <Alert>Le fichier est lu dans votre navigateur. Une référence de déclarant reste fictive et l’équipe suggérée doit être affectée ultérieurement.</Alert>
      <p className="muted">Chaque ligne doit commencer au statut <code>Reported</code>. L’historique vérifiable débute lors de l’inscription sur la chaîne.</p>
    </section>}
    {rows.length > 0 && !resultsOpen && <>
      <div className="inline import-file"><FileSpreadsheet size={17} />{fileName}<Button variant="ghost" size="sm" onClick={reset} disabled={!!work}>Changer de fichier</Button></div>
      <ImportPreview key={fileName} rows={rows} selected={selected} setSelected={setSelected} disabled={!!work || !!plan} />
      <div className="form-actions"><Button disabled={!!work || !rows.some((row) => canSelect(row) && selected.has(row.line))}
        onClick={() => void prepare(rows.filter((row) => canSelect(row) && selected.has(row.line)))}>Préparer la confirmation</Button></div>
    </>}
    {resultsOpen && <section className="panel">
      <div className="panel-heading"><div><h2>Résultats de l’import</h2><p>{results.filter((result) => result.phase === "confirmed").reduce((sum, result) => sum + result.rows.length, 0)} lignes confirmées · {remaining.length} à revérifier</p></div>
        <Button variant="outline" size="sm" disabled={!!work} onClick={reset}>Nouvel import</Button></div>
      {results.length ? <div className="table-scroll"><table><thead><tr><th>Lignes</th><th>Résultat</th><th>Transaction</th></tr></thead>
        <tbody>{results.map((entry, index) => <tr key={index}>
          <td className="audit-comment">{entry.rows.map((row) => {
            const externalId = identifier(row);
            const report = entry.registered?.find((registered) => registered.externalId === externalId);
            return <div key={row.line}>{report
              ? <Link to={"/signalements/" + report.id}>{externalId} · #{String(report.id)}</Link>
              : externalId}</div>;
          })}</td>
          <td><span className={"badge " + (entry.phase === "confirmed" ? "status-3" : entry.phase === "duplicate" ? "status-4" : "priority-3")}>
            {{ confirmed: "Confirmé", rejected: "Annulé", failed: "Échec", duplicate: "Déjà inscrit" }[entry.phase]}</span><small className="table-id">{entry.message}</small></td>
          <td>{entry.hash && <><CopyValue value={entry.hash} label="Copier le hash du lot" /><Button size="sm" variant="ghost" onClick={() => setHash(entry.hash!)}>Détails RPC</Button></>}</td>
        </tr>)}</tbody></table></div> : <EmptyState title={work ? "En attente de la première confirmation" : "Aucun lot soumis"} />}
      {!work && <div className="panel-foot">{remaining.length > 0 && <Button onClick={() => void prepare(remaining)}>Revérifier et réessayer</Button>}
        <Button variant="outline" asChild><Link to="/signalements">Consulter le registre</Link></Button></div>}
    </section>}
    <Dialog open={!!plan} onOpenChange={(open) => { if (!open) setPlan(null); }} title="Confirmer l’import" busy={!!work || transaction.busy}
      description="Vérifiez le volume et signez chaque lot séparément dans MetaMask. Les inscriptions confirmées restent dans le registre.">
      {plan && <><dl className="detail-grid">
        <div><dt>Signalements sélectionnés</dt><dd>{plan.reduce((sum, batch) => sum + batch.rows.length, 0)}</dd></div>
        <div><dt>Transactions prévues</dt><dd>{plan.length}</dd></div>
        <div className="span-2"><dt>Gaz total estimé</dt><dd>{plan.reduce((sum, batch) => sum + batch.estimatedGas, 0n).toLocaleString("fr-FR")} unités</dd></div>
      </dl><Alert tone="warning">Chaque lot est atomique. Les lots confirmés sont irréversibles sur le registre actif.</Alert></>}
      {work && <Loading label={work} />}
      <div className="dialog-actions"><Button variant="outline" disabled={!!work || transaction.busy} onClick={() => setPlan(null)}>Retour</Button>
        <Button disabled={!!work || transaction.busy || !sameAddress(plannedWallet, wallet.account)} onClick={() => void execute()}>Signer les lots</Button></div>
    </Dialog>
    <TransactionDialog hash={hash} close={() => setHash(null)} />
  </>;
}

export function ImportPage() {
  return <>
    <PageHeader title="Importer des signalements" description="Validez un fichier Excel ou CSV avant d’inscrire les lignes sélectionnées.">
      <Button asChild variant="outline"><a href={import.meta.env.BASE_URL + "modele-import.xlsx"} download="urban_issues.xlsx"><FileDown size={17} />Télécharger le modèle Excel</a></Button>
    </PageHeader>
    <WorkspaceGate role="municipality"><ImportWizard /></WorkspaceGate>
  </>;
}
