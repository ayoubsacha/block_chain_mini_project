import { Activity, Blocks, CheckCircle2, ChevronRight, ClipboardList, Clock3, FileSpreadsheet, HardHat, LayoutDashboard, Plus, Search, ShieldCheck, TriangleAlert } from "lucide-react";
import { Link } from "react-router";
import { PageHeader } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { ChainGate, Metrics, QueryContent } from "@/components/workspace";
import { useIssues } from "@/hooks/queries";
import { useWallet } from "@/features/wallet/WalletProvider";
import { IssueTable } from "@/features/issues/IssueTable";
import { Status } from "@/types/registry";

export function Home() {
  const wallet = useWallet();
  const issues = useIssues();
  const launch = [
    { to: "/declarer", title: "Déclarer un problème", description: "Créer un signalement avec MetaMask", icon: Plus },
    { to: "/signalements", title: "Consulter le registre", description: "Rechercher et suivre les signalements", icon: Search },
    { to: "/audit", title: "Vérifier une intervention", description: "Consulter les actions et transactions", icon: Activity },
    ...(wallet.roles.municipality ? [
      { to: "/municipalite", title: "Tableau municipal", description: "Consulter les indicateurs d’intervention", icon: LayoutDashboard },
      { to: "/municipalite/import", title: "Importer un fichier", description: "Valider et enregistrer un fichier Excel ou CSV", icon: FileSpreadsheet },
    ] : []),
    ...(wallet.roles.team ? [{ to: "/equipe", title: "Interventions", description: "Consulter les dossiers de votre équipe", icon: HardHat }] : []),
    ...(wallet.roles.admin ? [{ to: "/administration", title: "Administration", description: "Gérer les équipes et les rôles", icon: ShieldCheck }] : []),
  ];
  return <>
    <PageHeader title="Vue d’ensemble" description="Consultez les signalements urbains et suivez le traitement des dossiers inscrits sur la blockchain." />
    <ChainGate><QueryContent query={issues}>{(rows) => <Metrics items={[
      { label: "Signalements", value: rows.length, icon: ClipboardList },
      { label: "En cours", value: rows.filter((issue) => issue.status === Status.InProgress).length, icon: Clock3, tone: "metric-amber" },
      { label: "Résolus ou clôturés", value: rows.filter((issue) => issue.status >= Status.Resolved).length, icon: CheckCircle2, tone: "metric-green" },
      { label: "Priorité élevée ou critique", value: rows.filter((issue) => issue.priority >= 2).length, icon: TriangleAlert, tone: "metric-red" },
    ]} />}</QueryContent></ChainGate>

    <section className="section">
      <div className="section-head"><div><h2>Accès rapide</h2><p>Déclaration, consultation et suivi des interventions.</p></div></div>
      <div className="shortcut-grid">{launch.map(({ to, title, icon: Icon, description }) => <Link className="shortcut panel" key={to} to={to}>
        <span className="shortcut-icon"><Icon size={21} /></span><span><strong>{title}</strong><small>{description}</small></span><ChevronRight size={17} />
      </Link>)}</div>
    </section>

    <section className="panel section">
      <div className="panel-heading">
        <div><h2>Signalements récents</h2><p>Derniers dossiers enregistrés sur le réseau local.</p></div>
        <Button asChild size="sm" variant="outline"><Link to="/signalements">Tous les signalements</Link></Button>
      </div>
      <ChainGate><QueryContent query={issues}>{(rows) => <IssueTable rows={rows.slice(-5).reverse()} emptyDescription="Les nouveaux signalements apparaîtront ici après confirmation." />}</QueryContent></ChainGate>
    </section>

    <div className="info-strip"><span className="shortcut-icon"><Blocks size={21} /></span><div><strong>Traçabilité publique</strong>
      <p>Chaque action confirmée est inscrite dans l’historique du dossier. Ouvrez le registre d’audit pour retrouver son bloc, son acteur et sa transaction.</p></div></div>
  </>;
}
