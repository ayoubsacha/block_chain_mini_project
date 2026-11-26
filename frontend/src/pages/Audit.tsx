import { PageHeader } from "@/components/layout";
import { ChainGate, QueryContent } from "@/components/workspace";
import { useAudit, useIssues } from "@/hooks/queries";
import { AuditTable } from "@/features/audit/AuditViews";

export function Audit() {
  const audit = useAudit();
  const issues = useIssues();
  return <>
    <PageHeader title="Registre d’audit" description="Vérifiez les actions, leurs acteurs et les transactions enregistrées dans les blocs Hardhat." />
    <ChainGate><QueryContent query={issues}>{(reports) => <QueryContent query={audit}>{(entries) =>
      <AuditTable entries={entries} issues={reports} />}</QueryContent>}</QueryContent></ChainGate>
  </>;
}
