import { describe, expect, it } from "vitest";
import { publicPermissions, Status } from "@/types/registry";
import { availableOperations } from "@/features/municipality/permissions";
import { sessionPermissions } from "./WalletProvider";

const team = "0x90F79bf6EB2c4f870365E785982E1f101E93b906";
const roles = { admin: true, municipality: true, team: true };
const technical = { ...publicPermissions, team: true };
const civic = { ...publicPermissions, municipality: true };
const issue = (status: Status) => ({ status, assignedTeam: team });

describe("Permissions wallet et visibilité des opérations", () => {
  it("exposes multiple verified roles on the local chain", () => {
    expect(sessionPermissions({ account: team, chainId: 31337 }, roles)).toEqual(roles);
  });

  it("removes roles on disconnect, unsupported chain or inaccessible permissions", () => {
    expect(sessionPermissions({ account: null, chainId: 31337 }, roles)).toEqual(publicPermissions);
    expect(sessionPermissions({ account: team, chainId: 1 }, roles)).toEqual(publicPermissions);
    expect(sessionPermissions({ account: team, chainId: 31337 })).toEqual(publicPermissions);
  });

  it("only offers assignment and closure to municipal actors", () => {
    expect(availableOperations(issue(Status.Reported), team, civic)).toEqual(["assign"]);
    expect(availableOperations(issue(Status.Reported), team, technical)).toEqual([]);
    expect(availableOperations(issue(Status.Resolved), team, technical)).toEqual(["comment"]);
    expect(availableOperations(issue(Status.Resolved), team, civic)).toEqual(["close", "comment"]);
  });

  it("derives each role’s next actions and locks closed or foreign dossiers", () => {
    expect(availableOperations(issue(Status.Assigned), team.toLowerCase(), technical)).toEqual(["start", "comment"]);
    expect(availableOperations(issue(Status.InProgress), team, technical)).toEqual(["resolve", "comment"]);
    expect(availableOperations(issue(Status.Assigned), "0x123", technical)).toEqual([]);
    expect(availableOperations(issue(Status.Assigned), team, publicPermissions)).toEqual([]);
    expect(availableOperations(issue(Status.Closed), team, roles)).toEqual([]);
  });
});
