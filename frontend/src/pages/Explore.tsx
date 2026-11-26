import { Plus } from "lucide-react";
import { Link } from "react-router";
import { PageHeader } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { IssueBrowser } from "@/features/issues/IssueTable";
import { ChainGate, QueryContent, WorkspaceGate } from "@/components/workspace";
import { useIssues } from "@/hooks/queries";

function Registry({ management }: { management: boolean }) {
  const issues = useIssues();
  return <QueryContent query={issues}>{(rows) => <IssueBrowser issues={rows} management={management} emptyDescription="Le contrat ne contient encore aucun dossier." />}</QueryContent>;
}

export function Explore({ management = false }: { management?: boolean }) {
  return <>
    <PageHeader title={management ? "Gestion des dossiers" : "Signalements"} description={management ? "Recherchez un dossier, affectez une équipe ou suivez la prochaine étape." : "Explorez les dossiers du registre public."}>
      {management ? <Button asChild variant="outline"><Link to="/municipalite/import">Importer un fichier</Link></Button> : <Button asChild><Link to="/declarer"><Plus size={17} />Déclarer un problème</Link></Button>}
    </PageHeader>
    {management ? <WorkspaceGate role="municipality"><Registry management /></WorkspaceGate> : <ChainGate><Registry management={false} /></ChainGate>}
  </>;
}
