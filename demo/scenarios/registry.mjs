import assert from "node:assert/strict";
import { expect } from "@playwright/test";
import { ZeroAddress } from "ethers";

export const same = (actual, expected) => assert.equal(actual.toLowerCase(), expected.toLowerCase());

export async function verifyHistory(environment, id, index, actor, fromStatus, currentStatus, comment = "", action = 3) {
  const { contract, provider } = environment;
  const status = () => contract.getIssue(id).then((issue) => Number(issue.status));
  await expect.poll(status, { timeout: 25_000 }).toBe(currentStatus);
  await expect.poll(() => contract.getIssueHistoryCount(id)).toBe(BigInt(index + 1));
  const [history] = await contract.getIssueHistory(id, index, 1);
  const [event] = await contract.queryFilter(contract.filters.IssueHistoryRecorded(id, index), environment.deployment.deploymentBlock);
  assert.ok(event, "Événement d’historique absent");
  const receipt = await provider.getTransactionReceipt(event.transactionHash);
  const block = await provider.getBlock(event.blockNumber);
  assert.equal(receipt?.status, 1);
  same(receipt.from, actor);
  same(receipt.to, environment.deployment.address);
  same(history.actor, actor);
  assert.equal(history.hasPreviousStatus, fromStatus !== null);
  if (fromStatus !== null) assert.equal(Number(history.previousStatus), fromStatus);
  assert.equal(Number(history.newStatus), currentStatus);
  assert.equal(Number(history.action), action);
  assert.equal(history.comment, comment);
  assert.equal(Number(history.timestamp), block.timestamp);
  console.log("Reçu confirmé · dossier #" + id + " · bloc " + event.blockNumber + " · " + receipt.hash);
  return receipt.hash;
}

export async function verifyImport(environment, expectedIds, baseline, municipality) {
  const { contract } = environment;
  await expect.poll(() => contract.getIssueCount(), { timeout: 25_000 }).toBe(baseline + BigInt(expectedIds.length));
  const rows = [];
  for (const [index, identifier] of expectedIds.entries()) {
    const report = await contract.getIssueByExternalId(identifier);
    assert.equal(report.id, baseline + BigInt(index + 1));
    same(report.reporter, municipality);
    assert.equal(report.assignedTeam, ZeroAddress);
    assert.ok(report.reportDate < report.createdAt);
    rows.push({ identifier, id: String(report.id), hash: await verifyHistory(environment, report.id, 0, municipality, null, 0, "", 1) });
  }
  return rows;
}

async function rejectedCall(environment, actor, method, args, name) {
  const data = environment.contract.interface.encodeFunctionData(method, args);
  try {
    await environment.provider.call({ to: environment.deployment.address, from: actor, data });
  } catch (error) {
    const raw = error.data ?? error.info?.error?.data;
    const decoded = environment.contract.interface.parseError(typeof raw === "string" ? raw : raw?.data);
    assert.equal(decoded?.name, name, "Rejet inattendu pour " + method);
    return decoded;
  }
  throw new Error("Le contrat a accepté un appel censé échouer · " + method);
}

export async function verifySecurity(environment, id, importedId) {
  const { contract, deployment: { accounts, address } } = environment;
  const before = await contract.getIssueCount();
  const historyBefore = await contract.getIssueHistoryCount(id);
  const foreign = await rejectedCall(environment, accounts.citizen, "assignTeam", [id, accounts.team1], "AccessControlUnauthorizedAccount");
  const otherTeam = await rejectedCall(environment, accounts.team2, "updateStatus", [id, 2, "Action interdite"], "UnauthorizedIntervention");
  const invalid = await rejectedCall(environment, accounts.municipality, "updateStatus", [id, 2, "Retour interdit"], "InvalidTransition");
  const sample = await contract.getIssueByExternalId(importedId);
  const record = {
    externalIssueId: importedId, initialStatus: 0, reportedByLabel: sample.reportedByLabel, suggestedTeamLabel: sample.suggestedTeamLabel,
    report: { issueType: sample.issueType, location: sample.location, description: sample.description, reportDate: sample.reportDate, priority: sample.priority },
  };
  const duplicate = await rejectedCall(environment, accounts.municipality, "importIssues", [[record]], "DuplicateExternalId");
  assert.equal(await contract.getIssueCount(), before);
  assert.equal(await contract.getIssueHistoryCount(id), historyBefore);
  return {
    contract: address,
    errors: [foreign.name, otherTeam.name, invalid.name, duplicate.name],
    text: [
      "Réseau : Hardhat Local (31337) · méthode JSON-RPC eth_call",
      "Contrat : " + address, "",
      "Citizen01 → assignTeam(#" + id + ")",
      "  REVERT · " + foreign.name, "",
      "UrbanTeam02 → updateStatus(#" + id + ", InProgress)",
      "  REVERT · " + otherTeam.name + " · dossier #" + otherTeam.args[1], "",
      "Municipality → clôturé vers en cours (statuts " + invalid.args[0] + " → " + invalid.args[1] + ")",
      "  REVERT · " + invalid.name, "",
      "Municipality → importIssues(" + importedId + ")",
      "  REVERT · " + duplicate.name + "(" + duplicate.args[0] + ")", "",
      "Compteur et historique vérifiés après les quatre refus.",
    ].join("\n"),
  };
}

