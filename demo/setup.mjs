import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import ffmpeg from "ffmpeg-static";
import { browsers, extension, root, tools, walletVersion } from "./paths.mjs";
import { run } from "./processes.mjs";

const require = createRequire(import.meta.url);
const archiveName = "metamask-chrome-" + walletVersion + ".zip";
const archive = join(tools, archiveName);
const archiveUrl = "https://github.com/MetaMask/metamask-extension/releases/download/v" + walletVersion + "/" + archiveName;
const sha256 = {
  "12.6.2": "96536d9b73ed9e28ef07b5967f142d109cae720591a118a0ba10f086c4cf1467",
  "13.13.1": "2a38fc72d6072d4ae0bdb460840eb6f8a1e916f70a6510f8e1728a79ea9bd747",
  "13.59.0": "82ce5b5d0093ecb966fba05a195aa7b310554c65d30c502ebf852b0eefdfd55c",
}[walletVersion];

async function setup() {
  await mkdir(tools, { recursive: true });
  const env = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: browsers };
  const cli = join(dirname(require.resolve("playwright/package.json")), "cli.js");
  await run(process.execPath, [cli, "install", "chromium", "--no-shell"], {
    cwd: root, env, onLine: (line) => { if (line && !line.startsWith("|")) console.log(line); },
  });

  if (!existsSync(archive)) {
    const response = await fetch(archiveUrl, { signal: AbortSignal.timeout(120_000) });
    if (!response.ok) throw new Error("Archive MetaMask officielle indisponible (HTTP " + response.status + ").");
    const bytes = Buffer.from(await response.arrayBuffer());
    if (createHash("sha256").update(bytes).digest("hex") !== sha256) throw new Error("Archive MetaMask officielle non conforme au SHA-256 attendu.");
    await writeFile(archive, bytes);
  }
  const digest = createHash("sha256").update(await readFile(archive)).digest("hex");
  if (digest !== sha256) throw new Error("Archive MetaMask en cache invalide. Supprimez " + archive + " et relancez la préparation.");
  if (!existsSync(join(extension, "manifest.json"))) {
    await mkdir(extension, { recursive: true });
    if (process.platform === "win32") {
      await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
        "Expand-Archive -LiteralPath $env:CIVIC_DEMO_ARCHIVE -DestinationPath $env:CIVIC_DEMO_EXTENSION -Force"],
      { cwd: root, env: { ...env, CIVIC_DEMO_ARCHIVE: archive, CIVIC_DEMO_EXTENSION: extension } });
    } else {
      await run("unzip", ["-oq", archive, "-d", extension], { cwd: root, env });
    }
  }

  const manifest = JSON.parse(await readFile(join(extension, "manifest.json"), "utf8"));
  const installedVersion = manifest.version_name || manifest.version;
  if (installedVersion !== walletVersion) throw new Error("Version de MetaMask inattendue.");
  if (!ffmpeg || !(await stat(ffmpeg)).isFile()) throw new Error("FFmpeg est absent. Relancez npm ci.");
  const version = await run(ffmpeg, ["-version"]);
  const playwright = require("playwright/package.json").version;
  console.log("Node " + process.version + " | Playwright " + playwright + " | MetaMask " + installedVersion);
  console.log(version.split("\n")[0]);
}

setup().catch((error) => { console.error(error.message); process.exitCode = 1; });

