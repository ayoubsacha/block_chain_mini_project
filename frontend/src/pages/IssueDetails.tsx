import { ZeroAddress } from "ethers";
import { ArrowLeft, Check, MapPin } from "lucide-react";
import { Link, useParams } from "react-router";
import { PageHeader } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { CopyValue, EmptyState } from "@/components/ui/states";
import { ChainGate, QueryContent } from "@/components/workspace";
import { useDeployment, useHistory, useIssue, useTeams } from "@/hooks/queries";
import { Timeline } from "@/features/audit/AuditViews";
import { PriorityBadge, StatusBadge } from "@/features/issues/IssueTable";
import { IssueActions } from "@/features/municipality/IssueActions";
import { categories, dateLabel, issueLabel, sameAddress, statuses, timeLabel, type Issue } from "@/types/registry";

function Detail({ issue }: { issue: Issue }) {
  const { data: deployment } = useDeployment();
  const { data: teams } = useTeams();
  const history = useHistory(issue.id);
  const team = teams?.find((entry) => sameAddress(entry.wallet, issue.assignedTeam));
  return <>
    <PageHeader title={issueLabel(issue)} description={categories[issue.issueType]}>
      <Button asChild variant="outline"><Link to="/signalements"><ArrowLeft size={16} />Retour au registre</Link></Button>
    </PageHeader>
    <section className="panel detail-panel">
      <div className="detail-header"><div><span className="inline muted"><MapPin size={16} />{issue.location}</span><h2>Informations du dossier</h2></div>
        <div className="inline"><PriorityBadge value={issue.priority} /><StatusBadge value={issue.status} /></div></div>
      <p className="issue-description">{issue.description}</p>
      <dl className="detail-grid">
        <div><dt>Date déclarée</dt><dd>{dateLabel(issue.reportDate)}</dd></div>
        <div><dt>Inscription blockchain</dt><dd>{timeLabel(issue.createdAt)}</dd></div>
        <div><dt>Portefeuille déclarant</dt><dd><CopyValue value={issue.reporter} label="Copier le déclarant" full /></dd></div>
        <div><dt>Équipe affectée</dt><dd>{issue.assignedTeam !== ZeroAddress ?
          <>{team && <span className="team-label">{team.name}{!team.active && " · rôle révoqué"}</span>}<CopyValue value={issue.assignedTeam} label="Copier l’équipe" /></> : "Aucune affectation"}</dd></div>
        {issue.reportedByLabel && <div><dt>Référence déclarant du fichier</dt><dd>{issue.reportedByLabel}</dd></div>}
        {issue.suggestedTeamLabel && <div><dt>Équipe suggérée dans le fichier</dt><dd>{issue.suggestedTeamLabel}</dd></div>}
      </dl>
    </section>
    <section className="panel lifecycle-panel"><div className="panel-heading"><div><h2>Cycle du signalement</h2><p>État confirmé par le contrat.</p></div></div>
      <ol className="lifecycle">{statuses.map((status, index) => <li key={status} className={index <= issue.status ? "achieved" : ""} aria-current={index === issue.status ? "step" : undefined}>
        <span>{index < issue.status ? <Check size={16} /> : index + 1}</span><strong>{status}</strong>
      </li>)}</ol></section>
    <IssueActions issue={issue} />
    <section className="panel"><div className="panel-heading"><div><h2>Historique vérifiable</h2><p>Les entrées du contrat sont rapprochées des événements de transaction.</p></div>
      {deployment && <div className="contract-label"><span>Contrat</span><CopyValue value={deployment.address} label="Copier le contrat" /></div>}</div>
      <QueryContent query={history}>{(entries) => <Timeline entries={entries} />}</QueryContent>
    </section>
  </>;
}

function IssueQuery({ id }: { id: bigint }) {
  const issue = useIssue(id);
  return <QueryContent query={issue}>{(record) => <Detail key={String(record.id)} issue={record} />}</QueryContent>;
}

export function IssueDetails() {
  const { id = "" } = useParams();
  const validId = /^\d{1,78}$/.test(id) && BigInt(id) > 0n && BigInt(id) < 2n ** 256n;
  return validId ? <ChainGate><IssueQuery id={BigInt(id)} /></ChainGate> :
    <section className="panel"><EmptyState title="Signalement introuvable"><Button asChild variant="outline"><Link to="/signalements">Retour au registre</Link></Button></EmptyState></section>;
}
