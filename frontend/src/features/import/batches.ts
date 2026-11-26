import type { Contract } from "ethers";
import type { PreviewRow } from "./validation";

export interface Batch { rows: PreviewRow[]; estimatedGas: bigint }
export interface BatchResult {
  rows: PreviewRow[];
  phase: "confirmed" | "rejected" | "failed" | "duplicate";
  hash?: string;
  registered?: { externalId: string; id: bigint }[];
  message: string;
}

export async function planBatches(rows: PreviewRow[], contract: Contract, blockGasLimit: bigint): Promise<Batch[]> {
  if (!rows.length) return [];
  const maximum = Number(await contract.MAX_BATCH_SIZE());
  if (!Number.isSafeInteger(maximum) || maximum < 1) throw new Error("Limite du contrat invalide.");
  const budget = blockGasLimit * 65n / 100n;
  const ceiling = budget > 8_000_000n ? 8_000_000n : budget;
  const batches: Batch[] = [];
  for (let offset = 0; offset < rows.length;) {
    let size = Math.min(maximum, rows.length - offset);
    while (size > 0) {
      const slice = rows.slice(offset, offset + size);
      const gas = await contract.importIssues.estimateGas(slice.map((row) => row.data!));
      if (gas * 120n / 100n <= ceiling) {
        batches.push({ rows: slice, estimatedGas: gas });
        offset += size;
        break;
      }
      size = Math.floor(size / 2);
    }
    if (!size) throw new Error("Une ligne dépasse le budget de gaz local.");
  }
  return batches;
}
