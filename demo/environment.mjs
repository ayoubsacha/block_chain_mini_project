import { createRequire } from "node:module";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "node:net";
import { Contract, JsonRpcProvider, Wallet } from "ethers";
import { origin, root, rpcUrl } from "./paths.mjs";
import { run, start } from "./processes.mjs";

const require = createRequire(import.meta.url);
const blockchain = join(root, "blockchain");
const frontend = join(root, "frontend");
const hardhat = require.resolve("hardhat/internal/cli/bootstrap.js");
const vite = join(dirname(require.resolve("vite/package.json")), "bin/vite.js");
const redact = /private key|mnemonic|0x[0-9a-f]{64}/i;
const cleanLine = (line) => !redact.test(line);

async function freePort(url) {
  const { hostname, port } = new URL(url);
  await new Promise((resolve, reject) => {
    const socket = createServer();
    socket.once("error", (error) => reject(new Error("Port indisponible " + port + ". Mettez fin à votre autre service local avant de lancer la démo.", { cause: error })));
    socket.listen(Number(port), hostname, () => socket.close(resolve));
  });
}

async function ready(check, processes, label, timeout = 35_000) {
  const deadline = Date.now() + timeout;
  do {
    const stopped = processes.find(({ child }) => child.exitCode !== null);
    if (stopped) throw new Error(label + " indisponible.\n" + stopped.output.slice(-10).join("\n"));
    try { if (await check()) return; } catch { /* Le serveur démarre. */ }
    await delay(200);
  } while (Date.now() < deadline);
  throw new Error(label + " indisponible après " + timeout / 1000 + " secondes.");
}

async function localRpc(method) {
  const response = await fetch(rpcUrl, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(1500),
    body: JSON.stringify({ jsonrpc: "2.0", method, params: [], id: 1 }),
  });
  return (await response.json()).result;
}

export async function prepareEnvironment(directory, cleanup) {
  await Promise.all([freePort(rpcUrl), freePort(origin)]);
  const publicDir = join(directory, "public");
  await mkdir(publicDir, { recursive: true });
  const config = join(directory, "hardhat/config");
  const cache = join(directory, "hardhat/cache");
  await Promise.all([mkdir(config, { recursive: true }), mkdir(cache, { recursive: true })]);
  const env = {
    ...process.env, FORCE_COLOR: "0", HARDHAT_DISABLE_TELEMETRY_PROMPT: "true",
    ...(process.platform === "win32" ? { APPDATA: config, LOCALAPPDATA: cache } : { XDG_CONFIG_HOME: config, XDG_CACHE_HOME: cache }),
  };
  delete env.CIVIC_DEMO_MNEMONIC;
  delete env.VITE_RPC_URL;
  const contractTestOutput = join(directory, "contract-tests.log");
  const frontendTestOutput = join(directory, "frontend-tests.log");
  console.log("Compilation et tests Solidity…");
  await run(process.execPath, [hardhat, "compile"], { cwd: blockchain, env });
  await runContractTests(env, contractTestOutput);
  console.log("Tests de l’interface…");
  const vitest = join(dirname(require.resolve("vitest/package.json")), "vitest.mjs");
  const testOutput = await run(process.execPath, [vitest, "run", "--no-color"], { cwd: frontend, env, onLine: cleanLine });
  await writeFile(frontendTestOutput, testOutput);
  console.log(testOutput.split("\n").filter((line) => /Tests\s+\d+ passed/.test(line)).join("\n"));

  const mnemonic = Wallet.createRandom().mnemonic.phrase;
  const manifest = join(publicDir, "deployment.json");
  const deployEnv = { ...env, CIVIC_DEMO_MANIFEST: manifest };
  const chain = start(process.execPath, [hardhat, "node", "--hostname", "127.0.0.1"],
    { cwd: blockchain, env: { ...deployEnv, CIVIC_DEMO_MNEMONIC: mnemonic }, onLine: () => false });
  cleanup.push(() => stopProcess(chain));
  await ready(async () => await localRpc("eth_chainId") === "0x7a69", [chain], "Hardhat Local");
  // The Hardhat development node prints account secrets by default. Its output is discarded.
  const deploy = await run(process.execPath, [hardhat, "run", "scripts/deploy.ts", "--network", "localhost"],
    { cwd: blockchain, env: deployEnv, onLine: cleanLine });
  console.log(deploy.split("\n").find((line) => line.startsWith("UrbanIssueRegistry:")));
  const seed = await run(process.execPath, [hardhat, "run", "scripts/seed.ts", "--network", "localhost"],
    { cwd: blockchain, env: deployEnv, onLine: cleanLine });
  console.log(seed.trim());
  const deployment = JSON.parse(await readFile(manifest, "utf8"));
  const provider = new JsonRpcProvider(rpcUrl, 31337, { cacheTimeout: -1 });
  cleanup.push(() => provider.destroy());
  if (await provider.getCode(deployment.address) === "0x") throw new Error("Bytecode de démonstration absent.");
  const contract = new Contract(deployment.address, deployment.abi, provider);
  if (await contract.getIssueCount() !== 8n) throw new Error("Jeu de départ incomplet.");
  await copyFile(join(root, "frontend/public/modele-import.xlsx"), join(publicDir, "modele-import.xlsx"));
  const web = start(process.execPath, [vite, "--host", "127.0.0.1", "--strictPort"],
    { cwd: frontend, env: { ...env, CIVIC_DEMO_PUBLIC_DIR: publicDir, VITE_RPC_URL: rpcUrl } });
  cleanup.push(() => stopProcess(web));
  await ready(async () => {
    const response = await fetch(origin + "/deployment.json", { signal: AbortSignal.timeout(1500) });
    return response.ok && (await response.json()).deploymentBlockHash === deployment.deploymentBlockHash;
  }, [chain, web], "Frontend");
  console.log("Nœud et frontend opérationnels · " + origin);
  return { deployment, provider, contract, mnemonic, contractTestOutput, rerunContractTests: () => runContractTests(env, contractTestOutput) };
}

async function runContractTests(env, filename) {
  const output = await run(process.execPath, [hardhat, "test"], { cwd: blockchain, env, onLine: cleanLine });
  await writeFile(filename, output);
  console.log(output.split("\n").find((line) => /\d+ passing/.test(line))?.trim());
  return output;
}

async function stopProcess(process) {
  if (process.child.exitCode === null) process.child.kill();
  await Promise.race([process.done, delay(2_000)]).catch(() => {});
}

