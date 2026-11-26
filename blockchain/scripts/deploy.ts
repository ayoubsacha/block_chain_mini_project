import { artifacts, ethers } from "hardhat";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

async function main() {
  const [admin, municipality, citizen, team1, team2] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  if (network.chainId !== 31337n) throw new Error("Use Hardhat Local (31337).");

  const registry = await ethers.deployContract("UrbanIssueRegistry", [admin.address]);
  const receipt = await registry.deploymentTransaction()!.wait();
  if (!receipt || receipt.status !== 1) throw new Error("Deployment was not confirmed.");
  await (await registry.grantRole(await registry.MUNICIPALITY_ROLE(), municipality.address)).wait();
  await (await registry.registerTeam(team1.address, "Équipe Éclairage")).wait();
  await (await registry.registerTeam(team2.address, "Équipe Voirie et Réseaux")).wait();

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
    accounts: { administrator: admin.address, municipality: municipality.address, citizen: citizen.address, team1: team1.address, team2: team2.address },
  };
  for (const file of ["../../deployments/localhost.json", "../../frontend/public/deployment.json"]) {
    const path = resolve(__dirname, file);
    await mkdir(resolve(path, ".."), { recursive: true });
    await writeFile(path, JSON.stringify(config, null, 2) + "\n");
  }
  console.log("UrbanIssueRegistry:", config.address, "| bloc:", config.deploymentBlock);
  console.table(config.accounts);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
