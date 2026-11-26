import { id, ZeroHash, type InterfaceAbi } from "ethers";

export const network = {
  name: "Hardhat Local",
  chainId: 31337,
  hexId: "0x7a69",
  rpcUrl: import.meta.env.VITE_RPC_URL || "http://127.0.0.1:8545",
  symbol: "ETH",
};
export const roleIds = { admin: ZeroHash, municipality: id("MUNICIPALITY_ROLE"), team: id("TEAM_ROLE") };
export interface Deployment {
  address: string;
  abi: InterfaceAbi;
  chainId: number;
  deploymentBlock: number;
  deploymentTransaction: string;
  deploymentBlockHash: string;
}
