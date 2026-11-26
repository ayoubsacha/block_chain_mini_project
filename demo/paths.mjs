import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const root = fileURLToPath(new URL("../", import.meta.url));
export const runtime = resolve(root, "demo/.runtime");
export const tools = resolve(runtime, "tools");
export const browsers = resolve(tools, "browsers");
export const walletVersion = ["12.6.2", "13.13.1"].includes(process.env.CIVIC_DEMO_METAMASK)
  ? process.env.CIVIC_DEMO_METAMASK
  : "13.59.0";
export const extension = resolve(tools, "metamask-" + walletVersion);
export const output = resolve(root, "docs/demo");
export const screenshots = resolve(root, "docs/screenshots");
export const origin = "http://127.0.0.1:5173";
export const rpcUrl = "http://127.0.0.1:8545";
export const viewport = { width: 1920, height: 1000 };

