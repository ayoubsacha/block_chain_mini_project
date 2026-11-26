import { artifacts, ethers } from "hardhat";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import localAccounts from "./local-accounts.json";

async function main() {
  const network = await ethers.provider.getNetwork();
  if (network.chainId !== 31337n) throw new Error("Use Hardhat Local (31337).");

  const signers = await ethers.getSigners();
  const unlocked = new Set(signers.map((signer) => signer.address.toLowerCase()));
  const hasLocalAccounts = Object.values(localAccounts).every((address) => unlocked.has(address.toLowerCase()));
  const isolatedDemo = !!process.env.CIVIC_DEMO_MANIFEST && !hasLocalAccounts;
  if (!hasLocalAccounts && !isolatedDemo) throw new Error("Le nœud Hardhat ne fournit pas les comptes locaux configurés.");
  if (isolatedDemo && signers.length < 5) throw new Error("La démonstration isolée nécessite cinq comptes Hardhat.");

  let accounts = localAccounts;
  if (isolatedDemo) {
    const [administrator, municipality, citizen, team1, team2] = signers.map((signer) => signer.address);
    accounts = { administrator, municipality, citizen, team1, team2 };
  }
  const admin = await ethers.getSigner(accounts.administrator);
  const registry = await ethers.deployContract("UrbanIssueRegistry", [accounts.administrator], admin);
  const receipt = await registry.deploymentTransaction()!.wait();
  if (!receipt || receipt.status !== 1) throw new Error("Deployment was not confirmed.");
  await (await registry.grantRole(await registry.MUNICIPALITY_ROLE(), accounts.municipality)).wait();
  await (await registry.registerTeam(accounts.team1, isolatedDemo ? "Équipe Éclairage" : "UrbanTeam01")).wait();
  await (await registry.registerTeam(accounts.team2, isolatedDemo ? "Équipe Voirie et Réseaux" : "UrbanTeam02")).wait();

  const config = {
    address: await registry.getAddress(),
    abi: (await artifacts.readArtifact("UrbanIssueRegistry")).abi,
    chainId: Number(network.chainId),
    deploymentBlock: receipt.blockNumber,
    deploymentTransaction: receipt.hash,
    deploymentBlockHash: receipt.blockHash,
    rpcUrl: "http://127.0.0.1:8545",
    networkName: "Hardhat Local",
    currencySymbol: "ETH",
    accounts,
  };
  const outputFiles = process.env.CIVIC_DEMO_MANIFEST
    ? [process.env.CIVIC_DEMO_MANIFEST]
    : ["../../deployments/localhost.json", "../../frontend/public/deployment.json"];
  for (const file of outputFiles) {
    const path = resolve(__dirname, file);
    await mkdir(resolve(path, ".."), { recursive: true });
    await writeFile(path, JSON.stringify(config, null, 2) + "\n");
  }
  console.log("UrbanIssueRegistry:", config.address, "| bloc:", config.deploymentBlock);
  console.table(config.accounts);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
