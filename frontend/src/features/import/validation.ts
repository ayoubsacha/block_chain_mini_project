import { read, SSF, utils } from "xlsx";
import { byteLength, categories, categoryKeys, fields, MIN_DATE, priorities, priorityKeys, Status, statuses, type ImportInput } from "@/types/registry";

export const headers = ["issueId", "issueType", "location", "description", "reportDate", "priority", "reportedBy", "assignedTo", "status"] as const;
type Header = typeof headers[number];
export const maxFileSize = 2 * 1024 * 1024;
export const maxRows = 400;
export interface PreviewRow { line: number; raw: Record<Header, string>; errors: string[]; parsedDate: number | null; data?: ImportInput; alreadyRegistered?: boolean }

const text = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
const token = (value: unknown) => text(value).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const isoDate = /^(\d{4})-(\d{2})-(\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/;

export function parseReportDate(value: unknown, date1904: boolean): number | null {
  const string = text(value);
  if (!string) return null;
  if (typeof value === "number" || /^\d{1,6}(?:\.\d+)?$/.test(string)) {
    const serial = SSF.parse_date_code(Number(value), { date1904 });
    if (!serial || serial.y < 2000) return null;
    return Math.floor(Date.UTC(serial.y, serial.m - 1, serial.d, serial.H, serial.M, serial.S) / 1000);
  }
  const match = isoDate.exec(string);
  if (!match) return null;
  const day = new Date(match[1] + "-" + match[2] + "-" + match[3] + "T00:00:00Z");
  if (!Number.isFinite(day.valueOf()) || day.toISOString().slice(0, 10) !== string.slice(0, 10)) return null;
  const milliseconds = string.length === 10 ? day.valueOf() : Date.parse(string);
  return Number.isFinite(milliseconds) ? Math.floor(milliseconds / 1000) : null;
}

function checkText(label: string, value: string, max: number, errors: string[], required = true) {
  if (required && !value) errors.push(label + " manquant.");
  else if (byteLength(value) > max) errors.push(label + " dépasse " + max + " octets UTF-8.");
}

export function parseImport(bytes: ArrayBuffer, name: string, latestTimestamp: number): PreviewRow[] {
  if (!/\.(xlsx|csv)$/i.test(name)) throw new Error("Choisissez un fichier .xlsx ou .csv.");
  if (!bytes.byteLength || bytes.byteLength > maxFileSize) throw new Error("Taille autorisée : entre 1 octet et 2 Mio.");
  const xlsx = /\.xlsx$/i.test(name);
  const magic = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength));
  if (xlsx && (magic[0] !== 0x50 || magic[1] !== 0x4b || magic[2] !== 3 || magic[3] !== 4)) {
    throw new Error("Le fichier ne possède pas la structure d’un classeur .xlsx.");
  }
  let content: ArrayBuffer | string = bytes;
  if (!xlsx) {
    try { content = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
    catch { throw new Error("Le CSV doit être au format texte UTF-8."); }
    if (/\u0000/.test(content) || /^\s*[<\[{]/.test(content)) throw new Error("Le CSV doit être au format texte délimité.");
  }
  const book = read(content, { type: xlsx ? "array" : "string", raw: true, cellDates: false, cellFormula: true, sheetRows: maxRows + 2, sheets: [0], WTF: true });
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet?.["!ref"]) throw new Error("Aucune donnée dans la première feuille.");
  const bounds = utils.decode_range(sheet["!ref"]);
  if (bounds.e.r > maxRows || bounds.e.c > 39) throw new Error("Limite de 400 lignes de données et 40 colonnes par fichier.");
  const values = utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: "", blankrows: true, range: 0 });
  const first = values[0]?.map(text) || [];
  if (headers.some((header) => first.filter((value) => value === header).length !== 1)) {
    throw new Error("La première ligne doit comporter exactement une occurrence de chaque en-tête requis : " + headers.join(", ") + ".");
  }
  const columns = headers.map((name) => first.indexOf(name));
  const seen = new Map<string, number>();
  const result: PreviewRow[] = [];
  for (let rowIndex = 1; rowIndex < values.length; rowIndex++) {
    const row = values[rowIndex];
    const cells = columns.map((column) => sheet[utils.encode_cell({ r: rowIndex, c: column })]);
    const formula = cells.some((cell) => cell?.f || cell?.F) || columns.some((column) => /^\s*=/.test(text(row[column])));
    if (!formula && row.every((value) => !text(value) && typeof value !== "boolean")) continue;
    const raw = Object.fromEntries(headers.map((column, index) => [column, text(row[columns[index]])])) as Record<Header, string>;
    const errors: string[] = [];
    const externalId = raw.issueId.toUpperCase();
    if (formula) errors.push("Les formules ne sont pas acceptées.");
    if (cells.some((cell) => cell?.t === "e" || cell?.t === "b")) errors.push("Cellule booléenne ou erreur de calcul inattendue.");
    if (!/^[A-Z0-9][A-Z0-9-]{1,38}[A-Z0-9]$/.test(externalId) || externalId.startsWith("CITY-LIVE-")) {
      errors.push("Identifiant invalide ou préfixe CITY-LIVE- réservé.");
    } else seen.set(externalId, (seen.get(externalId) ?? 0) + 1);
    const issueType = categoryKeys.findIndex((key, index) => [token(key), token(categories[index])].includes(token(raw.issueType)));
    const priority = priorityKeys.findIndex((key, index) => [token(key), token(priorities[index])].includes(token(raw.priority)));
    if (issueType < 0) errors.push("Catégorie non reconnue.");
    if (priority < 0) errors.push("Priorité non reconnue.");
    const reportDate = parseReportDate(row[columns[4]], !!book.Workbook?.WBProps?.date1904);
    if (reportDate === null || reportDate < MIN_DATE || reportDate > latestTimestamp) errors.push("Date invalide. Saisissez une date ISO ou Excel du 01/01/2000 à aujourd’hui (heure du réseau).");
    if (!["reported", token(statuses[0])].includes(token(raw.status))) errors.push("Le statut initial doit être Reported. L’historique commence à l’inscription.");
    checkText("Lieu", raw.location, fields.location, errors);
    checkText("Description", raw.description, fields.description, errors);
    checkText("Référence déclarant", raw.reportedBy, fields.label, errors, false);
    checkText("Équipe suggérée", raw.assignedTo, fields.label, errors, false);

    result.push({
      line: rowIndex + 1, raw, errors, parsedDate: reportDate,
      data: errors.length ? undefined : {
        externalIssueId: externalId, initialStatus: Status.Reported,
        report: { issueType, priority, location: raw.location, description: raw.description, reportDate: reportDate! },
        reportedByLabel: raw.reportedBy, suggestedTeamLabel: raw.assignedTo,
      },
    });
  }
  if (!result.length) throw new Error("Aucune ligne de signalement dans la première feuille.");
  for (const row of result) {
    if ((seen.get(row.raw.issueId.toUpperCase()) ?? 0) > 1) {
      row.errors.push("Identifiant en double dans le fichier.");
      delete row.data;
    }
  }
  return result;
}

export function withBlockchainDuplicates(rows: PreviewRow[], existing: Set<string>): PreviewRow[] {
  return rows.map((row) => ({ ...row, alreadyRegistered: !!row.data && existing.has(row.data.externalIssueId) }));
}
