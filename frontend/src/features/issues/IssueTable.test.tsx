import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter } from "react-router";
import { IssueBrowser, IssueTable } from "./IssueTable";

afterEach(cleanup);

describe("États vides du registre", () => {
  it("shows a meaningful empty table with no phantom links", () => {
    render(<MemoryRouter><IssueTable rows={[]} emptyTitle="Aucune intervention affectée" emptyDescription="Les dossiers s’affichent après affectation." /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Aucune intervention affectée" })).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("hides pagination until there are issues to browse", () => {
    render(<MemoryRouter><IssueBrowser issues={[]} emptyDescription="Le registre est vide." /></MemoryRouter>);
    expect(screen.getByText("Le registre est vide.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Page suivante" })).toBeNull();
  });
});
