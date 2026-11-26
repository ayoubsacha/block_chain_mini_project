import { ethers } from "hardhat";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Contract, ContractTransactionResponse } from "ethers";
import type localAccounts from "./local-accounts.json";

async function main() {
  const manifestPath = process.env.CIVIC_DEMO_MANIFEST || resolve(__dirname, "../../deployments/localhost.json");
  const deployment = JSON.parse(await readFile(manifestPath, "utf8"));
  const receipt = await ethers.provider.getTransactionReceipt(deployment.deploymentTransaction);
  if ((await ethers.provider.getNetwork()).chainId !== 31337n || receipt?.blockHash !== deployment.deploymentBlockHash) {
    throw new Error("Relancez npm run deploy:local sur le nœud en cours.");
  }
  const registry = await ethers.getContractAt("UrbanIssueRegistry", deployment.address);
  if (await registry.getIssueCount() !== 0n) throw new Error("Le jeu de démonstration exige un registre vide. Pour repartir de zéro, redéployez.");
  const { municipality, citizen: citizenAddress, team1: team1Address, team2: team2Address } = deployment.accounts as typeof localAccounts;
  const unlocked = new Set((await ethers.getSigners()).map((signer) => signer.address.toLowerCase()));
  const operators = [municipality, citizenAddress, team1Address, team2Address];
  if (!operators.every((address) => typeof address === "string" && unlocked.has(address.toLowerCase()))) {
    throw new Error("Le nœud Hardhat ne fournit pas les comptes du manifeste de déploiement.");
  }
  const [municipalityRole, teamRole] = await Promise.all([registry.MUNICIPALITY_ROLE(), registry.TEAM_ROLE()]);
  const ready = await Promise.all([
    registry.hasRole(municipalityRole, municipality),
    registry.hasRole(teamRole, team1Address),
    registry.hasRole(teamRole, team2Address),
  ]);
  if (!ready.every(Boolean)) throw new Error("Le manifeste ne correspond pas aux rôles actifs du registre.");
  const [city, citizen, team1, team2] = await Promise.all(operators.map((address) => ethers.getSigner(address)));
  const issueRows = [
    [0, "Avenue du Belvédère", "Le lampadaire du passage piéton reste éteint après la tombée de la nuit.", 2, 4, team1],
    [1, "Rue des Orangers", "Nid-de-poule devant l’arrêt de bus, dans la voie de droite.", 2, 3, team2],
    [3, "Place des Amandiers", "Fuite au pied de la borne-fontaine, avec ruissellement sur le trottoir.", 3, 2, team2],
    [2, "Quartier des Jardins", "Deux bacs de collecte restent pleins au point de regroupement.", 1, 1, team2],
    [5, "Carrefour des Alizés", "Le feu piéton est éteint à proximité de la traversée.", 3, 0, team1],
    [6, "Square des Oliviers", "La rambarde de la rampe d’accès est desserrée.", 1, 0, team2],
    [4, "Allée des Mimosas", "Une grille d’évacuation est obstruée après la pluie.", 1, 0, team2],
    [0, "Promenade des Dunes", "L’éclairage de l’accès à la promenade clignote.", 0, 0, team1],
  ] as const;
  const latest = (await ethers.provider.getBlock("latest"))!.timestamp;
  const municipal = registry.connect(city) as Contract;
  const reporter = registry.connect(citizen) as Contract;
  for (const [index, row] of issueRows.entries()) {
    const [issueType, location, description, priority, stage, team] = row;
    const created: ContractTransactionResponse = await reporter.createIssue({
      issueType, location, description, priority, reportDate: latest - (8 - index) * 86400,
    });
    const confirmation = await created.wait();
    if (!confirmation) throw new Error("Création de démonstration en attente.");
    const event = confirmation.logs.map((log) => registry.interface.parseLog(log)).find((log) => log?.name === "IssueCreated");
    if (!event) throw new Error("Événement IssueCreated absent.");
    const id = event.args.issueId;
    const technician = registry.connect(team) as Contract;
    if (stage >= 1) await (await municipal.assignTeam(id, team.address)).wait();
    if (stage >= 2) await (await technician.updateStatus(id, 2, "Diagnostic sur place effectué.")).wait();
    if (stage >= 3) {
      await (await technician.addInterventionComment(id, "Intervention terminée sur le secteur signalé.")).wait();
      await (await technician.updateStatus(id, 3, "Réparation effectuée et testée sur place.")).wait();
    }
    if (stage >= 4) await (await municipal.updateStatus(id, 4, "Contrôle municipal effectué, service rétabli.")).wait();
  }
  console.log(String(await registry.getIssueCount()), "signalements fictifs confirmés sur", deployment.address);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
