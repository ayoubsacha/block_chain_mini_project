import { Contract, JsonRpcProvider, getAddress, type EventLog, type Result } from "ethers";
import { network, roleIds, type Deployment } from "@/contracts/config";
import type { AuditEntry, HistoryEntry, Issue, Permissions, Team } from "@/types/registry";

export const provider = new JsonRpcProvider(network.rpcUrl, network.chainId, { cacheTimeout: -1 });
const pageSize = 30;

export async function readDeployment(): Promise<Deployment> {
  const response = await fetch(import.meta.env.BASE_URL + "deployment.json", { cache: "no-store" });
  if (!response.ok || !response.headers.get("content-type")?.includes("json")) {
    throw new Error("Manifeste absent. Exécutez npm run deploy:local.");
  }
  const deployment = await response.json() as Deployment;
  if (deployment.chainId !== network.chainId || !Array.isArray(deployment.abi)) {
    throw new Error("Manifeste de déploiement incompatible.");
  }
  getAddress(deployment.address);
  const [actualChain, code, receipt] = await Promise.all([
    provider.send("eth_chainId", []),
    provider.getCode(deployment.address),
    provider.getTransactionReceipt(deployment.deploymentTransaction),
  ]);
  if (Number(actualChain) !== network.chainId || code === "0x" || !receipt || receipt.status !== 1 ||
      receipt.contractAddress?.toLowerCase() !== deployment.address.toLowerCase() ||
      receipt.blockHash !== deployment.deploymentBlockHash) {
    throw new Error("Contrat introuvable sur ce réseau. Redéployez le registre local.");
  }
  return deployment;
}

export const readContract = (deployment: Deployment) => new Contract(deployment.address, deployment.abi, provider);

function issueFrom(row: Result): Issue {
  return {
    id: row.id, externalIssueId: row.externalIssueId, issueType: Number(row.issueType),
    location: row.location, description: row.description, reportDate: Number(row.reportDate),
    createdAt: Number(row.createdAt), priority: Number(row.priority), reporter: row.reporter,
    reportedByLabel: row.reportedByLabel, assignedTeam: row.assignedTeam,
    suggestedTeamLabel: row.suggestedTeamLabel, status: Number(row.status),
  };
}

function historyFrom(row: Result, timestamp: number): HistoryEntry {
  return {
    index: row.index ?? row.historyIndex, action: Number(row.action), timestamp, actor: row.actor,
    hasPreviousStatus: row.hasPreviousStatus, previousStatus: Number(row.previousStatus),
    newStatus: Number(row.newStatus), assignedTeam: row.assignedTeam, comment: row.comment,
  };
}

async function collectPages<T>(count: bigint, fetchPage: (offset: bigint, size: number) => Promise<T[]>) {
  const result: T[] = [];
  for (let offset = 0n; offset < count; offset += BigInt(pageSize)) {
    result.push(...await fetchPage(offset, pageSize));
  }
  return result;
}

export async function getIssues(deployment: Deployment) {
  const registry = readContract(deployment);
  const blockTag = await provider.getBlockNumber();
  const total = await registry.getIssueCount({ blockTag }) as bigint;
  return collectPages(total, async (offset, limit) =>
    (await registry.getIssues(offset, limit, { blockTag }) as Result[]).map(issueFrom));
}

export async function getIssue(deployment: Deployment, id: bigint) {
  return issueFrom(await readContract(deployment).getIssue(id));
}

export async function getTeams(deployment: Deployment) {
  const registry = readContract(deployment);
  const blockTag = await provider.getBlockNumber();
  return collectPages<Team>(await registry.getTeamCount({ blockTag }), async (offset, limit) =>
    (await registry.getTeams(offset, limit, { blockTag }) as Result[]).map((row) => ({
      wallet: row.wallet, name: row.name, active: row.active,
    })));
}

export async function getPermissions(deployment: Deployment, wallet: string): Promise<Permissions> {
  const registry = readContract(deployment);
  const blockTag = await provider.getBlockNumber();
  const [admin, municipality, team] = await Promise.all(
    Object.values(roleIds).map((role) => registry.hasRole(role, wallet, { blockTag }) as Promise<boolean>),
  );
  return { admin, municipality, team };
}

async function historyLogs(registry: Contract, from: number, to: number, issueId?: bigint) {
  const filter = registry.filters.IssueHistoryRecorded(issueId ?? null);
  const logs: EventLog[] = [];
  for (let start = from; start <= to; start += 1500) {
    const page = await registry.queryFilter(filter, start, Math.min(start + 1499, to));
    for (const log of page) if ("args" in log) logs.push(log);
  }
  return logs;
}

export async function getHistory(deployment: Deployment, issueId: bigint): Promise<AuditEntry[]> {
  const registry = readContract(deployment);
  const blockTag = await provider.getBlockNumber();
  const count = await registry.getIssueHistoryCount(issueId, { blockTag }) as bigint;
  const [rows, logs] = await Promise.all([
    collectPages<Result>(count, (offset, limit) => registry.getIssueHistory(issueId, offset, limit, { blockTag })),
    historyLogs(registry, deployment.deploymentBlock, blockTag, issueId),
  ]);
  const byIndex = new Map(logs.map((log) => [log.args.historyIndex as bigint, log]));
  return rows.map((row) => {
    const entry = historyFrom(row, Number(row.timestamp));
    const log = byIndex.get(entry.index);
    const matches = log && log.args.actor === entry.actor && Number(log.args.action) === entry.action &&
      log.args.hasPreviousStatus === entry.hasPreviousStatus && Number(log.args.previousStatus) === entry.previousStatus &&
      Number(log.args.newStatus) === entry.newStatus && log.args.assignedTeam === entry.assignedTeam &&
      log.args.comment === entry.comment;
    return {
      ...entry, issueId, transactionHash: matches ? log.transactionHash : undefined,
      blockNumber: matches ? log.blockNumber : undefined, blockHash: matches ? log.blockHash : undefined,
    };
  });
}

export async function getAudit(deployment: Deployment): Promise<AuditEntry[]> {
  const registry = readContract(deployment);
  const logs = await historyLogs(registry, deployment.deploymentBlock, await provider.getBlockNumber());
  const hashes = [...new Set(logs.map((log) => log.blockHash))];
  const timestampByHash = new Map<string, number>();
  for (let offset = 0; offset < hashes.length; offset += 12) {
    await Promise.all(hashes.slice(offset, offset + 12).map(async (hash) => {
      const block = await provider.getBlock(hash);
      if (!block) throw new Error("Bloc introuvable. Actualisez le registre.");
      timestampByHash.set(hash, block.timestamp);
    }));
  }
  return logs.reverse().map((log) => ({
    ...historyFrom(log.args, timestampByHash.get(log.blockHash)!),
    issueId: log.args.issueId, transactionHash: log.transactionHash,
    blockNumber: log.blockNumber, blockHash: log.blockHash,
  }));
}

export async function getTransactionDetails(hash: string) {
  const [transaction, receipt] = await Promise.all([provider.getTransaction(hash), provider.getTransactionReceipt(hash)]);
  if (!transaction || !receipt) throw new Error("Transaction confirmée introuvable sur Hardhat Local.");
  const block = await provider.getBlock(receipt.blockHash);
  if (!block) throw new Error("Bloc introuvable.");
  return {
    hash, block: receipt.blockNumber, blockHash: receipt.blockHash, from: transaction.from,
    to: transaction.to, gasUsed: receipt.gasUsed, status: receipt.status, timestamp: block.timestamp,
  };
}

export async function existingExternalIds(deployment: Deployment, ids: string[]) {
  const registry = readContract(deployment);
  const blockTag = await provider.getBlockNumber();
  const existing = new Set<string>();
  const unique = [...new Set(ids)];
  for (let offset = 0; offset < unique.length; offset += 12) {
    await Promise.all(unique.slice(offset, offset + 12).map(async (externalId) => {
      if (await registry.lookupExternalId(externalId, { blockTag }) !== 0n) existing.add(externalId);
    }));
  }
  return existing;
}
