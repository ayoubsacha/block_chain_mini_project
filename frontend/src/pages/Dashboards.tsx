import { Activity, CalendarClock, CheckCircle2, ClipboardList, Clock3, FileSpreadsheet, HardHat, List, Plus, TriangleAlert, UsersRound } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Link } from "react-router";
import { PageHeader } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { Metrics, QueryContent, WorkspaceGate } from "@/components/workspace";
import { useAudit, useIssues } from "@/hooks/queries";
import { useWallet } from "@/features/wallet/WalletProvider";
import { IssueBrowser, IssueTable } from "@/features/issues/IssueTable";
import { Timeline } from "@/features/audit/AuditViews";
import { summarizeIssues } from "@/features/municipality/analytics";
import { sameAddress, statusColors, Status, type Issue } from "@/types/registry";

function MunicipalCharts({ issues }: { issues: Issue[] }) {
  const { byStatus, byCategory, byPriority, activity } = summarizeIssues(issues);
  if (!issues.length) return <section className="panel"><EmptyState title="Aucune donnée à représenter" description="Les graphiques seront disponibles après la première inscription." /></section>;
  return <div className="chart-grid">
    <section className="panel chart-panel">
      <div className="panel-heading"><div><h2>Activité des déclarations</h2><p>Dates déclarées · 10 jours d’activité au maximum</p></div></div>
      <div className="chart" role="img" aria-label={"Activité : " + activity.map(({ name, value }) => name + " " + value).join(", ")}>
        <ResponsiveContainer width="100%" height="100%"><BarChart data={activity} margin={{ top: 10, bottom: 4, left: -22, right: 10 }}>
          <CartesianGrid vertical={false} stroke="#e8eef5" /><XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} tick={{ fill: "#526178" }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} tick={{ fill: "#526178" }} />
          <Tooltip cursor={{ fill: "#edf4ff" }} formatter={(value) => [value, "Signalements"]} />
          <Bar dataKey="value" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
        </BarChart></ResponsiveContainer>
      </div>
    </section>
    <section className="panel chart-panel">
      <div className="panel-heading"><div><h2>Répartition par statut</h2><p>État actuel de chaque dossier</p></div></div>
      <div className="donut-view">
        <div className="donut-chart" aria-hidden="true"><ResponsiveContainer width="100%" height="100%">
          <PieChart><Pie data={byStatus} dataKey="value" nameKey="name" innerRadius="60%" outerRadius="86%" strokeWidth={2} isAnimationActive={false}>
            {byStatus.map((entry, index) => <Cell key={entry.name} fill={statusColors[index]} />)}
          </Pie></PieChart>
        </ResponsiveContainer></div>
        <ul className="chart-legend">{byStatus.map((item, index) => <li key={item.name}><span style={{ background: statusColors[index] }} />{item.name}<strong>{item.value}</strong></li>)}</ul>
      </div>
    </section>
    <section className="panel chart-panel">
      <div className="panel-heading"><div><h2>Signalements par catégorie</h2><p>Tous statuts confondus.</p></div></div>
      <div className="chart category-plot" role="img" aria-label={byCategory.map(({ name, value }) => name + " " + value).join(", ")}>
        <ResponsiveContainer width="100%" height="100%"><BarChart layout="vertical" data={byCategory} margin={{ left: 7, right: 20 }}>
          <CartesianGrid horizontal={false} stroke="#e8eef5" /><XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} />
          <YAxis type="category" dataKey="name" width={140} axisLine={false} tickLine={false} fontSize={12} tick={{ fill: "#526178" }} />
          <Tooltip formatter={(value) => [value, "Signalements"]} /><Bar dataKey="value" fill="#2563eb" radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false} />
        </BarChart></ResponsiveContainer>
      </div>
    </section>
    <section className="panel chart-panel">
      <div className="panel-heading"><div><h2>Répartition par priorité</h2><p>Tous statuts confondus.</p></div></div>
      <div className="chart category-plot" role="img" aria-label={byPriority.map(({ name, value }) => name + " " + value).join(", ")}>
        <ResponsiveContainer width="100%" height="100%"><BarChart layout="vertical" data={byPriority} margin={{ left: 7, right: 20 }}>
          <CartesianGrid horizontal={false} stroke="#e8eef5" /><XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} />
          <YAxis type="category" dataKey="name" width={75} axisLine={false} tickLine={false} fontSize={12} tick={{ fill: "#526178" }} />
          <Tooltip formatter={(value) => [value, "Signalements"]} /><Bar dataKey="value" fill="#536e9c" radius={[0, 4, 4, 0]} barSize={20} isAnimationActive={false} />
        </BarChart></ResponsiveContainer>
      </div>
    </section>
  </div>;
}

function MunicipalityContent() {
  const issues = useIssues();
  const audit = useAudit();
  return <QueryContent query={issues}>{(rows) => {
    const { byStatus, high } = summarizeIssues(rows);
    return <>
      <Metrics items={[
        { label: "Total des dossiers", value: rows.length, icon: ClipboardList },
        { label: "Signalés", value: byStatus[0].value, icon: List },
        { label: "Affectés", value: byStatus[1].value, icon: UsersRound },
        { label: "En cours", value: byStatus[2].value, icon: Clock3, tone: "metric-amber" },
        { label: "Résolus et clôturés", value: byStatus[3].value + byStatus[4].value, icon: CheckCircle2, tone: "metric-green" },
        { label: "Priorité élevée ou critique", value: high, icon: TriangleAlert, tone: "metric-red" },
      ]} />
      <MunicipalCharts issues={rows} />
      <section className="panel"><div className="panel-heading"><div><h2>Signalements récents</h2><p>Cinq dernières inscriptions.</p></div>
        <Button asChild variant="outline" size="sm"><Link to="/municipalite/gestion">Gérer les dossiers</Link></Button></div>
        <IssueTable rows={rows.slice(-5).reverse()} management />
      </section>
      <section className="panel"><div className="panel-heading"><div><h2>Activité blockchain</h2><p>Cinq dernières actions confirmées.</p></div>
        <Button asChild variant="outline" size="sm"><Link to="/audit">Ouvrir l’audit</Link></Button></div>
        <QueryContent query={audit}>{(entries) => <Timeline entries={entries.slice(0, 5)} compact />}</QueryContent>
      </section>
    </>;
  }}</QueryContent>;
}

export function Municipality() {
  return <>
    <PageHeader title="Tableau municipal" description="Suivez les dossiers et les interventions à partir du registre local.">
      <Button asChild variant="outline"><Link to="/municipalite/import"><FileSpreadsheet size={17} />Importer Excel / CSV</Link></Button>
    </PageHeader>
    <WorkspaceGate role="municipality"><MunicipalityContent /></WorkspaceGate>
  </>;
}

function PersonalContent({ technical }: { technical: boolean }) {
  const { account } = useWallet();
  const issues = useIssues();
  const audit = useAudit();
  return <QueryContent query={issues}>{(rows) => {
    const relevant = rows.filter((issue) => sameAddress(account, technical ? issue.assignedTeam : issue.reporter));
    const relevantIds = new Set(relevant.map((issue) => issue.id));
    return <>
      <Metrics items={[
        { label: technical ? "Interventions affectées" : "Signalements soumis", value: relevant.length, icon: technical ? HardHat : ClipboardList },
        { label: technical ? "À démarrer" : "En attente d’affectation", value: relevant.filter((issue) => issue.status === (technical ? Status.Assigned : Status.Reported)).length, icon: CalendarClock },
        { label: "En cours", value: relevant.filter((issue) => issue.status === Status.InProgress).length, icon: Activity, tone: "metric-amber" },
        { label: "Résolus ou clôturés", value: relevant.filter((issue) => issue.status >= Status.Resolved).length, icon: CheckCircle2, tone: "metric-green" },
      ]} />
      <IssueBrowser issues={relevant} management={technical} emptyTitle={technical ? "Aucune intervention affectée" : "Vous n’avez encore soumis aucun signalement"} emptyDescription={technical ? "Les dossiers apparaissent lorsqu’une municipalité affecte votre portefeuille." : "Vos dossiers confirmés apparaîtront dans cette liste."} />
      <section className="panel"><div className="panel-heading"><div><h2>{technical ? "Transactions des interventions" : "Activité récente"}</h2><p>Dernières actions concernant ces dossiers.</p></div></div>
        <QueryContent query={audit}>{(entries) => <Timeline entries={entries.filter((entry) => relevantIds.has(entry.issueId)).slice(0, 8)} compact />}</QueryContent>
      </section>
    </>;
  }}</QueryContent>;
}

export function Citizen() {
  return <><PageHeader title="Mes signalements" description="Suivez les dossiers soumis par votre portefeuille."><Button asChild><Link to="/declarer"><Plus size={17} />Nouveau signalement</Link></Button></PageHeader>
    <WorkspaceGate><PersonalContent technical={false} /></WorkspaceGate></>;
}

export function TechnicalTeam() {
  return <><PageHeader title="Interventions" description="Suivez et documentez les dossiers affectés à votre équipe." />
    <WorkspaceGate role="team"><PersonalContent technical /></WorkspaceGate></>;
}
