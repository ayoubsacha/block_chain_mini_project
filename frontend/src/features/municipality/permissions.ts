import { sameAddress, Status, type Issue, type Permissions } from "@/types/registry";

export type IssueOperation = "assign" | "start" | "resolve" | "close" | "comment";

export function availableOperations(issue: Pick<Issue, "assignedTeam" | "status">, wallet: string | null, roles: Permissions): IssueOperation[] {
  if (!wallet || issue.status === Status.Closed) return [];
  if (issue.status === Status.Reported) return roles.municipality ? ["assign"] : [];

  const canIntervene = roles.municipality || (roles.team && sameAddress(wallet, issue.assignedTeam));
  if (!canIntervene) return [];

  if (issue.status === Status.Assigned) return ["start", "comment"];
  if (issue.status === Status.InProgress) return ["resolve", "comment"];
  return roles.municipality ? ["close", "comment"] : ["comment"];
}
