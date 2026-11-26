import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { describe, expect, it } from "vitest";
import { utils, write } from "xlsx";
import { headers, parseImport, parseReportDate, withBlockchainDuplicates } from "./validation";

const timestamp = Date.parse("2026-11-26T12:00:00Z") / 1000;
const sample = ["CITY-EX-001", "StreetLight", "Place des Tilleuls", "Ampoule éteinte.", "2026-01-12", "High", "Citoyen01", "Éclairage", "Reported"];
const csv = (lines: string[][]) => new TextEncoder().encode(lines.map((row) => row.join(",")).join("\n")).buffer;
const fixture = (name: string) => Uint8Array.from(readFileSync(new URL("../../../../data/" + name, import.meta.url))).buffer;

describe("Import de fichiers", () => {
  it("preserves the exact columns and normalizes categories, priorities and identifiers", () => {
    const normalized = ["city-ex-001", "Éclairage public", ...sample.slice(2, 5), "Élevée", ...sample.slice(6)];
    const rows = parseImport(csv([[...headers], normalized]), "test.csv", timestamp);
    expect(rows[0].errors).toEqual([]);
    expect(rows[0].data).toMatchObject({
      externalIssueId: "CITY-EX-001", initialStatus: 0, report: { priority: 2, issueType: 0 },
      reportedByLabel: "Citoyen01", suggestedTeamLabel: "Éclairage",
    });
  });

  it("agrees across the two supplied valid fixtures with native Excel dates", () => {
    const workbook = parseImport(fixture("urban_issues.xlsx"), "urban_issues.xlsx", timestamp);
    const csvRows = parseImport(fixture("urban_issues.csv"), "urban_issues.csv", timestamp);
    expect(workbook).toHaveLength(15);
    expect(workbook.every((row) => row.errors.length === 0)).toBe(true);
    expect(workbook.map((row) => row.data)).toEqual(csvRows.map((row) => row.data));
  });

  it("parses 1900 and 1904 serials and validates ISO calendar dates and time zones", () => {
    expect(parseReportDate(46034, false)).toBe(1768176000);
    expect(parseReportDate(44572, true)).toBe(1768176000);
    expect(parseReportDate("2026-01-12T02:00:00+02:00", false)).toBe(1768176000);
    for (const value of ["2026-02-30", "2026-01-02T24:00:00Z", "2026-01-02T12:00:00", "12/01/2026", 60]) {
      expect(parseReportDate(value, false)).toBeNull();
    }
  });

  it("reports duplicates in the file and already-registered blockchain identifiers independently", () => {
    const rows = parseImport(csv([[...headers], sample, ["city-ex-001", ...sample.slice(1)], ["CITY-EX-002", ...sample.slice(1)]]), "test.csv", timestamp);
    expect(rows.slice(0, 2).every((row) => row.errors.includes("Identifiant en double dans le fichier."))).toBe(true);
    expect(withBlockchainDuplicates(rows, new Set(["CITY-EX-002"])).map((row) => row.alreadyRegistered)).toEqual([false, false, true]);
  });

  it("flags missing fields, unknown choices, reserved identifiers and historical statuses in the mixed fixture", () => {
    const rows = parseImport(fixture("urban_issues_invalid.xlsx"), "urban_issues_invalid.xlsx", timestamp);
    expect(rows.filter((row) => !!row.data)).toHaveLength(1);
    expect(rows[2].errors).toContain("Lieu manquant.");
    expect(rows[3].errors.some((error) => error.includes("Date invalide"))).toBe(true);
    expect(rows[4].errors.some((error) => error.includes("Reported"))).toBe(true);
    expect(rows[5].errors.some((error) => error.includes("réservé"))).toBe(true);
  });

  it("rejects malformed format, missing or repeated headers, and files exceeding row limits", () => {
    expect(() => parseImport(csv([[...headers], sample]), "fake.xlsx", timestamp)).toThrow("structure");
    expect(() => parseImport(csv([["id"], sample]), "bad.csv", timestamp)).toThrow("en-tête");
    expect(() => parseImport(csv([[...headers, "status"], sample]), "bad.csv", timestamp)).toThrow("en-tête");
    expect(() => parseImport(csv([[...headers], ...Array.from({ length: 401 }, () => sample)]), "large.csv", timestamp)).toThrow("400 lignes");
  });

  it("disallows Excel formulas and enforces UTF-8 limits and the current network timestamp", () => {
    const workbook = utils.book_new();
    const sheet = utils.aoa_to_sheet([[...headers], sample, sample.map((value, index) => index === 0 ? "VERY-LONG" : index === 2 ? "é".repeat(61) : index === 4 ? "2099-01-01" : value)]);
    sheet.D2 = { t: "str", v: "cache", f: "1+1" };
    utils.book_append_sheet(workbook, sheet, "Import");
    const bytes = write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const rows = parseImport(bytes, "formula.xlsx", timestamp);
    expect(rows[0].errors).toContain("Les formules ne sont pas acceptées.");
    expect(rows[1].errors).toContain("Lieu dépasse 120 octets UTF-8.");
    expect(rows[1].errors.some((error) => error.includes("Date invalide"))).toBe(true);
  });
});
