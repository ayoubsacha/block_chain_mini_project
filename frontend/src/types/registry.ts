export const categoryKeys = ["StreetLight", "RoadDamage", "WasteCollection", "WaterLeak", "SewerSystem", "TrafficSignal", "PublicInfrastructure", "Other"] as const;
export const categories = ["Éclairage public", "Voirie", "Collecte des déchets", "Fuite d’eau", "Assainissement", "Signalisation", "Infrastructure publique", "Autre"] as const;
export const priorityKeys = ["Low", "Medium", "High", "Critical"] as const;
export const priorities = ["Faible", "Moyenne", "Élevée", "Critique"] as const;
export const statuses = ["Signalé", "Affecté", "En cours", "Résolu", "Clôturé"] as const;
export const actions = ["Création", "Import", "Affectation", "Changement de statut", "Commentaire"] as const;
export const statusColors = ["#2563eb", "#7666b8", "#b16b14", "#17844d", "#607189"];
export const fields = { location: 120, description: 600, label: 64, comment: 400, externalId: 40 };
export const MIN_DATE = 946684800;

export enum Status { Reported, Assigned, InProgress, Resolved, Closed }
export enum Action { Created, Imported, TeamAssigned, StatusUpdated, CommentAdded }
export interface ReportInput {
  issueType: number;
  location: string;
  description: string;
  reportDate: number;
  priority: number;
}
export interface Issue extends ReportInput {
  id: bigint;
  externalIssueId: string;
  createdAt: number;
  reporter: string;
  reportedByLabel: string;
  assignedTeam: string;
  suggestedTeamLabel: string;
  status: Status;
}
export interface ImportInput {
  externalIssueId: string;
  report: ReportInput;
  reportedByLabel: string;
  suggestedTeamLabel: string;
  initialStatus: Status.Reported;
}
export interface Team { wallet: string; name: string; active: boolean }
export interface Permissions { admin: boolean; municipality: boolean; team: boolean }
export interface HistoryEntry {
  index: bigint;
  action: Action;
  timestamp: number;
  actor: string;
  hasPreviousStatus: boolean;
  previousStatus: Status;
  newStatus: Status;
  assignedTeam: string;
  comment: string;
}
export interface AuditEntry extends HistoryEntry {
  issueId: bigint;
  transactionHash?: string;
  blockNumber?: number;
  blockHash?: string;
}
export const publicPermissions: Permissions = { admin: false, municipality: false, team: false };
export const issueLabel = (issue: Pick<Issue, "id" | "externalIssueId">) => issue.externalIssueId || "CITY-LIVE-" + issue.id;
export const sameAddress = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const byteLength = (value: string) => new TextEncoder().encode(value).length;
export const shortHex = (value: string) => value.slice(0, 8) + "…" + value.slice(-5);
export const dateLabel = (value: number) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "UTC" }).format(value * 1000);
export const timeLabel = (value: number) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" }).format(value * 1000) + " UTC";
