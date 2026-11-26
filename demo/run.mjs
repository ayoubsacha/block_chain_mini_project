import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { browsers, runtime } from "./paths.mjs";

const mode = process.argv[2];
if (!["prepare", "test", "record", "manual"].includes(mode)) throw new Error("Mode de démonstration inconnu.");
process.env.PLAYWRIGHT_BROWSERS_PATH = browsers;

const cleanup = [];
let stopped;
let active;
let interruption;
const requestedStop = new Promise((resolveStop) => { interruption = resolveStop; });
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    console.log("Arrêt de la démonstration · " + signal);
    interruption(signal);
    if (active && mode !== "prepare") {
      process.exitCode = 130;
      void stop();
    }
  });
}

function stop() {
  if (stopped) return stopped;
  stopped = (async () => {
    for (const close of cleanup.reverse()) {
      try { await close(); } catch (error) { console.warn("Nettoyage : " + error.message); }
    }
  })();
  return stopped;
}

async function removeProfile(ownedDirectory) {
  const target = resolve(ownedDirectory, "profile");
  if (!target.startsWith(resolve(runtime) + sep) || target !== join(ownedDirectory, "profile")) {
    throw new Error("Refus de supprimer un profil hors de la démonstration.");
  }
  await rm(target, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
}

try {
  await mkdir(runtime, { recursive: true });
  const directory = await mkdtemp(join(runtime, "run-"));
  cleanup.push(() => removeProfile(directory));
  const { prepareEnvironment } = await import("./environment.mjs");
  const { openWallet } = await import("./wallet.mjs");
  active = true;
  const environment = await prepareEnvironment(directory, cleanup);
  const browser = await openWallet(directory, environment, { manual: mode === "manual" });
  cleanup.push(() => browser.context.close());
  delete environment.mnemonic;

  if (mode === "prepare") {
    console.log("Environnement isolé prêt. Ctrl+C libère les ports. Les modes test et record préparent automatiquement leur propre instance.");
    if (process.env.CIVIC_DEMO_PREFLIGHT_ONLY !== "1") await requestedStop;
  } else {
    const { runScenario } = await import("./scenarios/main.mjs");
    const recordingMode = mode === "record" || mode === "manual";
    const { createPresentation } = await import("./presentation.mjs");
    const presentation = await createPresentation(browser, directory, recordingMode);
    cleanup.push(() => presentation.close());
    const report = await runScenario(environment, browser, presentation);
    if (recordingMode) Object.assign(report, await presentation.exportVideo());
    await writeFile(join(directory, "report.json"), JSON.stringify(report, null, 2) + "\n");
    console.log("Scénario complet réussi · " + join(directory, "report.json"));
  }
} catch (error) {
  console.error(error.stack || error.message);
  if (!process.exitCode) process.exitCode = 1;
} finally {
  await stop();
}

