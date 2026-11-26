import { expect } from "chai";
import { ethers } from "hardhat";
import { BaseContract, Contract, ContractTransactionResponse } from "ethers";

const DATE = 1735689600;
const report = { issueType: 0, location: "Place du Belvédère", description: "Lampadaire éteint", reportDate: DATE, priority: 2 };
const record = (externalIssueId: string, overrides = {}) =>
  ({ externalIssueId, report, reportedByLabel: "Citoyen fictif", suggestedTeamLabel: "Éclairage", initialStatus: 0, ...overrides });

async function fixture() {
  const [admin, city, citizen, team, otherTeam, outsider] = await ethers.getSigners();
  const registry = await ethers.deployContract("UrbanIssueRegistry", [admin.address]);
  const municipalityRole = await registry.MUNICIPALITY_ROLE();
  const teamRole = await registry.TEAM_ROLE();
  await registry.grantRole(municipalityRole, city.address);
  await registry.registerTeam(team.address, "Éclairage");
  await registry.registerTeam(otherTeam.address, "Voirie");
  const as = (signer: typeof admin) => registry.connect(signer) as BaseContract as Contract;
  const create = () => as(citizen).createIssue(report);
  const assign = () => as(city).assignTeam(1, team.address);
  const start = () => as(team).updateStatus(1, 2, "");
  const resolve = () => as(team).updateStatus(1, 3, "Luminaire remplacé");
  const close = () => as(city).updateStatus(1, 4, "Contrôle final effectué");
  return { registry, admin, city, citizen, team, otherTeam, outsider, municipalityRole, teamRole, as, create, assign, start, resolve, close };
}

describe("UrbanIssueRegistry", function () {
  it("deploys an empty registry and configures the first administrator", async () => {
    const { registry, admin, citizen } = await fixture();
    expect(await ethers.provider.getCode(await registry.getAddress())).not.to.equal("0x");
    expect(await registry.hasRole(ethers.ZeroHash, admin.address)).to.equal(true);
    expect(await registry.hasRole(ethers.ZeroHash, citizen.address)).to.equal(false);
    expect(await registry.getIssueCount()).to.equal(0);
    await expect(ethers.deployContract("UrbanIssueRegistry", [ethers.ZeroAddress])).to.be.revertedWithCustomError(registry, "InvalidWallet");
  });

  it("protects the last administrator and allows role grants and revocations", async () => {
    const { registry, admin, city, outsider, as, municipalityRole } = await fixture();
    await expect(as(outsider).grantRole(municipalityRole, outsider.address)).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    await expect(registry.revokeRole(ethers.ZeroHash, admin.address)).to.be.revertedWithCustomError(registry, "LastAdministrator");
    await expect(registry.renounceRole(ethers.ZeroHash, admin.address)).to.be.revertedWithCustomError(registry, "LastAdministrator");
    await expect(registry.grantRole(ethers.ZeroHash, outsider.address)).to.emit(registry, "RoleGranted");
    await expect(registry.revokeRole(municipalityRole, city.address)).to.emit(registry, "RoleRevoked");
    expect(await registry.hasRole(municipalityRole, city.address)).to.equal(false);
  });

  it("registers a report with an independent timestamp, reporter and sequential IDs", async () => {
    const { registry, citizen, create } = await fixture();
    const tx: ContractTransactionResponse = await create();
    const receipt = (await tx.wait())!;
    await expect(tx).to.emit(registry, "IssueCreated").withArgs(1, 0, citizen.address, "");
    await create();
    const issue = await registry.getIssue(1);
    expect(issue.id).to.equal(1);
    expect(issue.reportDate).to.equal(DATE);
    expect(issue.createdAt).to.equal((await ethers.provider.getBlock(receipt.blockNumber))!.timestamp);
    expect(issue.reporter).to.equal(citizen.address);
    expect(issue.status).to.equal(0);
    expect(issue.assignedTeam).to.equal(ethers.ZeroAddress);
    expect((await registry.getIssue(2)).id).to.equal(2);
  });

  it("rejects unknown IDs for reads, comments, assignment and status changes", async () => {
    const { registry, city, team, as } = await fixture();
    for (const call of [() => registry.getIssue(0), () => registry.getIssue(9), () => registry.getIssueHistory(9, 0, 1), () => registry.getIssueHistoryCount(9), () => as(city).assignTeam(9, team.address), () => as(city).updateStatus(9, 2, ""), () => as(city).addInterventionComment(9, "x")]) {
      await expect(call()).to.be.revertedWithCustomError(registry, "IssueNotFound");
    }
  });

  it("rejects invalid dates, blank fields, overlong text and invalid enums", async () => {
    const { registry } = await fixture();
    for (const [field, value] of [["location", " \t"], ["location", "\u00a0\u2009"], ["location", "é".repeat(61)], ["description", ""], ["description", "x".repeat(601)], ["reportDate", 1], ["reportDate", 4102444800]] as const) {
      await expect(registry.createIssue({ ...report, [field]: value })).to.be.revertedWithCustomError(registry, "InvalidField").withArgs(field);
    }
    await expect(registry.createIssue({ ...report, issueType: 8 })).to.be.reverted;
    await expect(registry.createIssue({ ...report, priority: 4 })).to.be.reverted;
    await expect(registry.createIssue({ ...report, description: "Le panneau indique ☀️ et 🚧." })).to.emit(registry, "IssueCreated");
  });

  it("registers teams once, requires admin and lists active role membership", async () => {
    const { registry, outsider, team, as, teamRole } = await fixture();
    await expect(registry.registerTeam(outsider.address, "Réseaux")).to.emit(registry, "TeamRegistered");
    await expect(registry.registerTeam(outsider.address, "Doublon")).to.be.revertedWithCustomError(registry, "TeamAlreadyRegistered");
    await expect(as(team).registerTeam(team.address, "Non autorisé")).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    await expect(registry.registerTeam(ethers.ZeroAddress, "Non valide")).to.be.revertedWithCustomError(registry, "InvalidWallet");
    await registry.revokeRole(teamRole, team.address);
    expect((await registry.getTeams(0, 1))[0].active).to.equal(false);
    await registry.grantRole(teamRole, team.address);
    expect((await registry.getTeams(0, 1))[0].active).to.equal(true);
  });

  it("assigns only active registered teams and only from the municipality", async () => {
    const { registry, city, citizen, team, outsider, as, create, assign } = await fixture();
    await create();
    await expect(as(citizen).assignTeam(1, team.address)).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    await expect(as(city).assignTeam(1, outsider.address)).to.be.revertedWithCustomError(registry, "TeamInactive");
    await expect(assign()).to.emit(registry, "TeamAssigned").withArgs(1, 1, team.address, city.address);
    expect((await registry.getIssue(1)).assignedTeam).to.equal(team.address);
    await expect(assign()).to.be.revertedWithCustomError(registry, "InvalidTransition");
  });

  it("executes the valid lifecycle through closure and records actor, timestamp and index", async () => {
    const { registry, citizen, team, city, as, create, assign, start, resolve, close } = await fixture();
    await create(); await assign(); await start();
    await expect(as(team).addInterventionComment(1, "Diagnostic terminé")).to.emit(registry, "InterventionCommentAdded").withArgs(1, 3, team.address);
    await expect(resolve()).to.emit(registry, "IssueStatusUpdated").withArgs(1, 4, team.address, 2, 3);
    const transaction = await close();
    const receipt = await transaction.wait();
    await expect(transaction).to.emit(registry, "IssueHistoryRecorded").withArgs(1, 5, city.address, 3, true, 3, 4, team.address, "Contrôle final effectué");
    const history = await registry.getIssueHistory(1, 0, 50);
    expect(history.map((entry: { index: bigint }) => entry.index)).to.deep.equal([0n, 1n, 2n, 3n, 4n, 5n]);
    expect(history[0].hasPreviousStatus).to.equal(false);
    expect(history[0].actor).to.equal(citizen.address);
    expect(history[2].actor).to.equal(team.address);
    expect(history[3].comment).to.equal("Diagnostic terminé");
    expect(history[5].timestamp).to.equal((await ethers.provider.getBlock(receipt.blockNumber))!.timestamp);
    expect((await registry.getIssue(1)).status).to.equal(4);
    expect(await registry.getIssueHistoryCount(1)).to.equal(6);
    await expect(close()).to.be.revertedWithCustomError(registry, "InvalidTransition");
    await expect(as(team).addInterventionComment(1, "Après clôture")).to.be.revertedWithCustomError(registry, "InvalidTransition");
  });

  it("rejects skipped, repeated and backward transitions and requires resolution and closure notes", async () => {
    const { registry, city, team, as, create, assign, start, resolve } = await fixture();
    await create();
    await expect(as(city).updateStatus(1, 2, "")).to.be.revertedWithCustomError(registry, "InvalidTransition");
    await assign();
    await expect(as(city).updateStatus(1, 3, "Trop tôt")).to.be.revertedWithCustomError(registry, "InvalidTransition");
    await start();
    await expect(start()).to.be.revertedWithCustomError(registry, "InvalidTransition");
    await expect(as(team).updateStatus(1, 1, "Retour")).to.be.revertedWithCustomError(registry, "InvalidTransition");
    await expect(as(team).updateStatus(1, 3, " ")).to.be.revertedWithCustomError(registry, "InvalidField").withArgs("comment");
    await resolve();
    await expect(as(city).updateStatus(1, 4, "")).to.be.revertedWithCustomError(registry, "InvalidField").withArgs("comment");
    await expect(as(team).updateStatus(1, 4, "Fermer")).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
  });

  it("rejects citizens, other teams and revoked teams while preserving municipal intervention", async () => {
    const { registry, citizen, city, team, otherTeam, teamRole, as, create, assign } = await fixture();
    await create(); await assign();
    for (const actor of [citizen, otherTeam]) {
      await expect(as(actor).updateStatus(1, 2, "")).to.be.revertedWithCustomError(registry, "UnauthorizedIntervention");
      await expect(as(actor).addInterventionComment(1, "Non autorisé")).to.be.revertedWithCustomError(registry, "UnauthorizedIntervention");
    }
    await registry.revokeRole(teamRole, team.address);
    await expect(as(team).updateStatus(1, 2, "")).to.be.revertedWithCustomError(registry, "UnauthorizedIntervention");
    await create();
    await expect(as(city).assignTeam(2, team.address)).to.be.revertedWithCustomError(registry, "TeamInactive");
    await as(city).updateStatus(1, 2, "");
    await as(city).updateStatus(1, 3, "Intervention municipale");
    expect((await registry.getIssue(1)).status).to.equal(3);
  });

  it("imports reports atomically with per-issue events, lookup and unverified source labels", async () => {
    const { registry, city, as } = await fixture();
    const tx = await as(city).importIssues([record("CITY-2026-001"), record("CITY-2026-002")]);
    await expect(tx).to.emit(registry, "IssuesImported").withArgs(city.address, 1, 2);
    await expect(tx).to.emit(registry, "IssueHistoryRecorded").withArgs(2, 0, city.address, 1, false, 0, 0, ethers.ZeroAddress, "");
    const issue = await registry.getIssueByExternalId("CITY-2026-002");
    expect(issue.reportedByLabel).to.equal("Citoyen fictif");
    expect(issue.suggestedTeamLabel).to.equal("Éclairage");
    expect(issue.reporter).to.equal(city.address);
    expect(issue.assignedTeam).to.equal(ethers.ZeroAddress);
    expect(await registry.lookupExternalId("CITY-2026-002")).to.equal(2);
    await expect(registry.getIssueByExternalId("ABSENT")).to.be.revertedWithCustomError(registry, "ExternalIdNotFound");
  });

  it("rejects duplicate IDs across and within batches without committing any preceding row", async () => {
    const { registry, city, as } = await fixture();
    await as(city).importIssues([record("DUP-001")]);
    for (const rows of [[record("NEW-001"), record("DUP-001")], [record("NEW-001"), record("NEW-001")]]) {
      await expect(as(city).importIssues(rows)).to.be.revertedWithCustomError(registry, "DuplicateExternalId");
      expect(await registry.lookupExternalId("NEW-001")).to.equal(0);
      expect(await registry.getIssueCount()).to.equal(1);
    }
  });

  it("validates import authorization, namespace, initial status and fields on-chain", async () => {
    const { registry, city, citizen, as } = await fixture();
    await expect(as(citizen).importIssues([record("VALID")])).to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
    for (const id of ["CITY-LIVE-2", "lower", "-BAD", "NO-", "A 1"]) {
      await expect(as(city).importIssues([record("GOOD"), record(id)])).to.be.revertedWithCustomError(registry, "InvalidExternalId");
    }
    await expect(as(city).importIssues([record("GOOD", { initialStatus: 4 })])).to.be.revertedWithCustomError(registry, "InvalidInitialStatus");
    await expect(as(city).importIssues([record("FIRST"), record("GOOD", { reportedByLabel: "x".repeat(65) })])).to.be.revertedWithCustomError(registry, "InvalidField");
    expect(await registry.getIssueCount()).to.equal(0);
  });

  it("enforces batch and pagination boundaries", async () => {
    const { registry, city, as } = await fixture();
    const size = Number(await registry.MAX_BATCH_SIZE());
    const rows = Array.from({ length: size + 1 }, (_, index) => record("BATCH-" + index));
    await expect(as(city).importIssues([])).to.be.revertedWithCustomError(registry, "InvalidBatchSize");
    await expect(as(city).importIssues(rows)).to.be.revertedWithCustomError(registry, "InvalidBatchSize");
    await as(city).importIssues(rows.slice(0, size));
    expect((await registry.getIssues(9, 2)).map((issue: { id: bigint }) => issue.id)).to.deep.equal([10n]);
    expect(await registry.getIssues(10, 1)).to.have.length(0);
    expect(await registry.getIssueHistory(1, 1, 1)).to.have.length(0);
    expect(await registry.getTeams(2, 1)).to.have.length(0);
    for (const limit of [0, 51]) {
      await expect(registry.getIssues(0, limit)).to.be.revertedWithCustomError(registry, "InvalidPageSize");
    }
  });
});
