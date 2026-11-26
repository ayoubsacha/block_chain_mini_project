import { useState } from "react";
import { ZeroAddress } from "ethers";
import { useQuery } from "@tanstack/react-query";
import { Blocks, ExternalLink, Search } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { CopyValue, EmptyState } from "@/components/ui/states";
import { QueryContent } from "@/components/workspace";
import { getTransactionDetails } from "@/services/registry";
import { actions, issueLabel, shortHex, statuses, timeLabel, type AuditEntry, type Issue } from "@/types/registry";
import { FilterSelect, Pagination } from "@/features/issues/IssueTable";

function Transition({ entry }: { entry: AuditEntry }) {
  return <span>{entry.hasPreviousStatus && statuses[entry.previousStatus] !== statuses[entry.newStatus] && <>{statuses[entry.previousStatus]} <span aria-hidden="true">→</span> </>}{statuses[entry.newStatus]}</span>;
}

export function TransactionDialog({ hash, close }: { hash: string | null; close: () => void }) {
  const query = useQuery({ queryKey: ["registry", "transaction", hash], queryFn: () => getTransactionDetails(hash!), enabled: !!hash, retry: false });
  return <Dialog open={!!hash} onOpenChange={(open) => { if (!open) close(); }} title="Transaction locale" description="Métadonnées lues directement sur le réseau Hardhat Local.">
    {hash && <QueryContent query={query}>{(data) => <dl className="detail-grid">
      <div className="span-2"><dt>Hash de transaction</dt><dd><CopyValue value={data.hash} label="Copier le hash" full /></dd></div>
      <div><dt>Bloc</dt><dd>#{data.block}</dd></div>
      <div><dt>Résultat</dt><dd>{data.status === 1 ? "Confirmée" : "Échec"}</dd></div>
      <div><dt>Émetteur</dt><dd><CopyValue value={data.from} label="Copier l’émetteur" /></dd></div>
      <div><dt>Destinataire</dt><dd>{data.to ? <CopyValue value={data.to} label="Copier le destinataire" /> : "Déploiement"}</dd></div>
      <div><dt>Gaz consommé</dt><dd>{data.gasUsed.toLocaleString("fr-FR")}</dd></div>
      <div><dt>Horodatage</dt><dd>{timeLabel(data.timestamp)}</dd></div>
      <div className="span-2"><dt>Hash du bloc</dt><dd><CopyValue value={data.blockHash} label="Copier le hash du bloc" full /></dd></div>
    </dl>}</QueryContent>}
    <div className="dialog-actions"><Button variant="outline" onClick={close}>Fermer</Button></div>
  </Dialog>;
}

export function Timeline({ entries, compact = false }: { entries: AuditEntry[]; compact?: boolean }) {
  const [hash, setHash] = useState<string | null>(null);
  if (!entries.length) return <EmptyState title="Aucune action enregistrée" />;
  return <>
    <ol className={"timeline " + (compact ? "timeline-compact" : "")}>{entries.map((entry) => <li key={entry.issueId + "/" + entry.index}>
      <span className="timeline-dot"><Blocks size={14} /></span>
      <div className="timeline-content">
        <div className="timeline-title"><strong>{actions[entry.action]}</strong><time dateTime={new Date(entry.timestamp * 1000).toISOString()}>{timeLabel(entry.timestamp)}</time></div>
        <p><Transition entry={entry} />{compact && <> · <Link to={"/signalements/" + entry.issueId}>Dossier #{String(entry.issueId)}</Link></>}</p>
        {entry.comment && <p className="comment-text">{entry.comment}</p>}
        {!compact && <div className="timeline-metadata">
          <span>Acteur <CopyValue value={entry.actor} label="Copier l’acteur" /></span>
          {entry.assignedTeam !== ZeroAddress && <span>Équipe <CopyValue value={entry.assignedTeam} label="Copier l’équipe" /></span>}
        </div>}
        {entry.transactionHash ? <div className="timeline-metadata">
          <span>Bloc #{entry.blockNumber}</span>
          <Button size="sm" variant="ghost" onClick={() => setHash(entry.transactionHash!)}><ExternalLink size={14} />{shortHex(entry.transactionHash)}</Button>
          {!compact && <CopyValue value={entry.transactionHash} label="Copier le hash de transaction" />}
        </div> : <span className="muted">Action stockée, journal de transaction indisponible.</span>}
      </div>
    </li>)}</ol>
    <TransactionDialog hash={hash} close={() => setHash(null)} />
  </>;
}

export function AuditTable({ entries, issues }: { entries: AuditEntry[]; issues: Issue[] }) {
  const [report, setReport] = useState("");
  const [actor, setActor] = useState("");
  const [action, setAction] = useState("");
  const [page, setPage] = useState(0);
  const [hash, setHash] = useState<string | null>(null);
  const labels = new Map(issues.map((issue) => [issue.id, issueLabel(issue)]));
  const identifier = (id: bigint) => labels.get(id) ?? "Dossier #" + id;
  const rows = entries.filter((entry) =>
    (!report.trim() || [identifier(entry.issueId), String(entry.issueId)].some((value) => value.toLowerCase().includes(report.trim().toLowerCase()))) &&
    (!actor.trim() || entry.actor.toLowerCase().includes(actor.trim().toLowerCase())) &&
    (!action || entry.action === Number(action)));
  const pageSize = 10;
  const visiblePage = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1));

  return <section className="panel">
    <div className="filterbar">
      <label className="search-field"><Search size={17} /><input aria-label="Filtrer par identifiant" placeholder="Identifiant du dossier" value={report} onChange={(event) => { setReport(event.target.value); setPage(0); }} /></label>
      <label className="search-field"><Search size={17} /><input aria-label="Filtrer par acteur" placeholder="Adresse de l’acteur" value={actor} onChange={(event) => { setActor(event.target.value); setPage(0); }} /></label>
      <FilterSelect label="Toutes les actions" values={actions} value={action} onChange={(value) => { setAction(value); setPage(0); }} />
    </div>
    {rows.length === 0 ? <EmptyState title={entries.length ? "Aucun résultat" : "Aucune action sur le registre"} description={entries.length ? "Modifiez les filtres." : "Les transactions confirmées apparaîtront ici."} /> :
      <div className="table-scroll"><table className="audit-table">
        <thead><tr><th>Action / Signalement</th><th>Acteur</th><th>Statut précédent / nouveau</th><th>Équipe</th><th>Commentaire</th><th>Horodatage du bloc</th><th>Transaction</th></tr></thead>
        <tbody>{rows.slice(visiblePage * pageSize, (visiblePage + 1) * pageSize).map((entry) => <tr key={entry.issueId + "/" + entry.index}>
          <td><span className="table-title">{actions[entry.action]}</span><Link className="table-id" to={"/signalements/" + entry.issueId}>{identifier(entry.issueId)}</Link></td>
          <td><CopyValue value={entry.actor} label="Copier l’acteur" /></td>
          <td><span className="nowrap">{entry.hasPreviousStatus ? statuses[entry.previousStatus] : "—"} → {statuses[entry.newStatus]}</span></td>
          <td>{entry.assignedTeam === ZeroAddress ? "—" : <CopyValue value={entry.assignedTeam} label="Copier l’équipe" />}</td>
          <td className="audit-comment">{entry.comment || "—"}</td>
          <td className="nowrap">{timeLabel(entry.timestamp)}<span className="table-id muted">Bloc #{entry.blockNumber}</span></td>
          <td>{entry.transactionHash && <><CopyValue value={entry.transactionHash} label="Copier le hash" /><Button variant="ghost" size="sm" onClick={() => setHash(entry.transactionHash!)}>Détails RPC</Button></>}</td>
        </tr>)}</tbody>
      </table></div>}
    <Pagination page={visiblePage} size={pageSize} count={rows.length} onChange={setPage} />
    <TransactionDialog hash={hash} close={() => setHash(null)} />
  </section>;
}
