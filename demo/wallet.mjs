import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, expect } from "@playwright/test";
import { MetaMask } from "@synthetixio/synpress-metamask/playwright";
import { extension, origin, rpcUrl, viewport, walletVersion } from "./paths.mjs";

export const names = {
  administrator: "System Administrator", municipality: "Municipality", citizen: "Citizen01",
  team1: "UrbanTeam01", team2: "UrbanTeam02",
};
const lower = (value) => value?.toLowerCase();
export const addressButton = (address) => address.slice(0, 6) + "…" + address.slice(-4);

export async function openWallet(directory, environment, { manual = false } = {}) {
  if (!existsSync(join(extension, "manifest.json"))) throw new Error("Exécutez npm run demo:setup avant le scénario.");
  const context = await chromium.launchPersistentContext(join(directory, "profile"), {
    channel: "chromium", headless: !manual && process.env.CIVIC_DEMO_HEADED !== "1", viewport, deviceScaleFactor: 1, locale: "en-US",
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`,
      "--disable-background-networking", "--disable-notifications",
      ...(walletVersion === "12.6.2" ? ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"] : []),
      "--window-size=1920,1050"],
  });
  context.setDefaultTimeout(12_000);
  try {
    const worker = context.serviceWorkers().find((item) => item.url().startsWith("chrome-extension://")) ||
      await context.waitForEvent("serviceworker", { predicate: (item) => item.url().startsWith("chrome-extension://"), timeout: 30_000 });
    const extensionId = new URL(worker.url()).host;
    const extensionUrl = "chrome-extension://" + extensionId + "/";
    const walletPage = await getHomePage(context, extensionUrl);
    walletPage.setDefaultTimeout(22_000);
    const password = randomBytes(24).toString("hex");
    const mnemonic = environment.mnemonic;
    const walletErrors = [];
    const walletError = (error) => walletErrors.push((error.message || "").replaceAll(mnemonic, "[masqué]").replaceAll(password, "[masqué]"));
    walletPage.on("pageerror", walletError);
    const wallet = await initialize(new MetaMask(context, walletPage, password, extensionId), mnemonic, extensionUrl).catch((error) => {
      if (walletErrors.length) console.log("Erreurs de l’extension · " + [...new Set(walletErrors)].slice(0, 4).join(" · "));
      throw error;
    }).finally(() => walletPage.off("pageerror", walletError));
    const app = await context.newPage();
    await app.goto(origin, { waitUntil: "domcontentloaded" });
    await expect(app.getByRole("heading", { name: "Vue d’ensemble", exact: true })).toBeVisible({ timeout: 30_000 });
    const browser = { context, app, walletPage: wallet.page, wallet, extensionId, extensionUrl, manual, accounts: environment.deployment.accounts };
    await configureNetwork(browser);
    await expect.poll(() => rpc(app, "eth_chainId"), { timeout: 20_000 }).toBe("0x7a69");
    const installed = await app.evaluate(() => window.ethereum?.isMetaMask === true);
    if (!installed) throw new Error("MetaMask ne fournit pas de portefeuille EIP-1193 sur CivicLedger.");
    if ((await rpc(app, "eth_accounts")).length !== 0) throw new Error("Le profil de démonstration possède déjà une autorisation de site.");
    console.log("Véritable extension MetaMask initialisée · RPC 31337 · 5 comptes jetables");
    return browser;
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function getHomePage(context, base) {
  const current = context.pages().find((page) => page.url().startsWith(base + "home.html"));
  const page = current || await context.newPage();
  await page.goto(base + "home.html", { waitUntil: "domcontentloaded" });
  return page;
}

async function initialize(wallet, mnemonic, extensionUrl) {
  async function declineMetrics() {
    for (const [id, name] of [["metametrics-opt-in", "Basic usage data"], ["metametrics-datacollection-opt-in", "Marketing data"]]) {
      const control = wallet.page.locator("#" + id);
      if (await control.count() && await control.isChecked().catch(() => false)) {
        await wallet.page.getByText(name, { exact: true }).click();
      }
    }
  }
  const stage = async (label, work) => {
    console.log("MetaMask · " + label);
    try {
      await work();
    } catch (error) {
      const lines = String(error.message || "").split("\n");
      const reason = lines.find((line) => /waiting for|strict mode violation/.test(line))
        || (label !== "initialiser le portefeuille jetable" && lines[0]);
      throw new Error("Échec d’initialisation MetaMask · " + label + (reason ? "\n" + reason.trim() : ""));
    }
  };
  await stage("initialiser le portefeuille jetable", async () => {
    if (walletVersion === "12.6.2") {
      const page = wallet.page;
      const importButton = page.getByTestId("onboarding-import-wallet");
      await importButton.waitFor();
      const terms = page.getByTestId("onboarding-terms-checkbox");
      if (await terms.isVisible() && !(await terms.isChecked().catch(() => false))) await terms.click();
      await importButton.click();
      await page.getByTestId("metametrics-no-thanks").click();
      for (const [index, word] of mnemonic.split(" ").entries()) {
        await page.getByTestId("import-srp__srp-word-" + index).fill(word);
      }
      await page.getByTestId("import-srp-confirm").click();
      await page.getByTestId("create-password-new").fill(wallet.password);
      await page.getByTestId("create-password-confirm").fill(wallet.password);
      await page.getByTestId("create-password-terms").click();
      await page.getByTestId("create-password-import").click();
      return;
    }
    try {
      await wallet.importWallet(mnemonic);
    } catch (error) {
      // Recent MetaMask releases changed the final telemetry screen after vault import.
      if (!String(error.message).includes("#metametrics-opt-in")) {
        const controls = (await wallet.page.locator("h1:visible,h2:visible,button:visible").allTextContents().catch(() => []))
          .map((label) => label.trim().slice(0, 36));
        console.log("Écran MetaMask · " + new URL(wallet.page.url()).hash + " · " + JSON.stringify(controls));
        throw error;
      }
      const route = new URL(wallet.page.url()).hash;
      console.log("MetaMask · adaptation de l’écran de confidentialité " + route);
      if (/onboarding\/(metametrics|help-us-improve)/.test(route)) {
        await declineMetrics();
        await wallet.page.getByTestId("metametrics-i-agree").click();
      } else if (/onboarding\/(welcome|import|create-password)/.test(route)) {
        throw error;
      }
    }
  });
  await stage("terminer l’accueil de l’extension", async () => {
    if (wallet.page.isClosed()) {
      const restored = await wallet.context.newPage();
      await restored.goto(extensionUrl + "home.html");
      wallet = new MetaMask(wallet.context, restored, wallet.password, wallet.extensionId);
    }
    const account = wallet.page.locator(wallet.homePage.selectors.accountMenu.accountButton);
    const metrics = wallet.page.getByTestId("metametrics-i-agree");
    const completion = wallet.page.getByTestId("onboarding-complete-done")
      .or(wallet.page.getByTestId("passkey-maybe-later-button"))
      .or(metrics)
      .or(wallet.page.getByTestId("pin-extension-next"))
      .or(wallet.page.getByTestId("pin-extension-done"))
      .or(wallet.page.getByRole("button", { name: /^(got it|done|open wallet|open metamask|complete|next|skip|not now|maybe later)$/i }))
      .filter({ visible: true });
    try {
      for (let step = 0; step < 7; step++) {
        await account.or(completion).first().waitFor({ state: "visible", timeout: 18_000 });
        if (await account.isVisible()) {
          const close = wallet.page.getByTestId("popover-close").filter({ visible: true }).first();
          if (await close.isVisible()) await close.click();
          return;
        }
        if (await metrics.isVisible()) {
          await declineMetrics();
          if (await metrics.isVisible()) await metrics.click();
        } else await completion.first().click();
      }
      await account.waitFor();
    } catch (error) {
      if (!wallet.page.isClosed()) {
        const route = new URL(wallet.page.url()).hash;
        const controls = (await wallet.page.locator("h1:visible,h2:visible,button:visible").allTextContents().catch(() => []))
          .map((label) => label.trim().slice(0, 45));
        console.log("Contrôles MetaMask après l’import · " + route + " · " + JSON.stringify(controls));
        if (/^#\/?onboarding\/completion$/.test(route)) {
          await wallet.page.goto(extensionUrl + "home.html");
          try { await account.waitFor({ timeout: 6000 }); return; } catch { /* Report the visible route. */ }
        }
      }
      throw error;
    }
  });
  await stage("nommer les cinq comptes", async () => {
    const page = wallet.page;
    if (await page.getByTestId("side-nav-accounts-add-button").count()) {
      for (const [index, name] of Object.values(names).entries()) {
        const original = "Account " + (index + 1);
        if (index > 0) {
          const add = page.getByTestId("add-multichain-account-button").first();
          await add.click();
          await expect(page.getByText(original, { exact: true }).first()).toBeVisible({ timeout: 25_000 });
        }
        await renameModernAccount(page, original, name);
        await page.goto(extensionUrl + "home.html");
        await expect(page.getByTestId("account-menu-icon")).toBeVisible({ timeout: 20_000 });
      }
    } else {
      await wallet.renameAccount("Account 1", names.administrator);
      for (const name of [names.municipality, names.citizen, names.team1, names.team2]) await wallet.addNewAccount(name);
    }
  });
  await stage("sélectionner Citizen01", () => selectWalletAccount(wallet, names.citizen));
  return wallet;
}

function accountRow(page, name) {
  return page.getByTestId("account-list-item").filter({ has: page.getByText(name, { exact: true }) }).filter({ visible: true }).first();
}

async function renameModernAccount(page, original, name) {
  let row = accountRow(page, original);
  if (await row.count() === 0) {
    await page.getByTestId("account-menu-icon").click();
    row = accountRow(page, original);
  }
  await row.hover();
  await row.getByTestId("account-list-item-menu-button").click();
  await page.getByTestId("account-list-menu-details").click();
  await page.getByTestId("account-name-action").click();
  await page.getByTestId("account-name-input").fill(name);
  await page.getByTestId("account-name-confirm-button").click();
}

async function selectWalletAccount(wallet, name) {
  if (await wallet.page.getByTestId("side-nav-accounts-add-button").count()) {
    await accountRow(wallet.page, name).click();
  } else {
    await wallet.switchAccount(name);
  }
}

async function configureNetwork(browser) {
  if (await rpc(browser.app, "eth_chainId") === "0x7a69") return;
  console.log("MetaMask · configuration du réseau Hardhat Local");
  const request = async (method, params) => {
    let outcome;
    const pending = browser.app.evaluate(([method, params]) => window.ethereum.request({ method, params }), [method, params])
      .then((value) => { outcome = { ok: true, value }; }, (error) => { outcome = { ok: false, error }; });
    const expires = Date.now() + 25_000;
    while (!outcome && Date.now() < expires) {
      const popup = await findNotification(browser, 500);
      if (!popup) continue;
      const approve = popup.getByTestId("confirmation-submit-button")
        .or(popup.getByTestId("page-container-footer-next"))
        .or(popup.getByRole("button", { name: /^(Approve|Confirm|Add network|Switch network|Allow|Continue)$/i }))
        .filter({ visible: true }).last();
      if (await approve.isVisible() && await approve.isEnabled()) await approve.click();
      await delay(300);
    }
    if (!outcome) throw new Error("Confirmation MetaMask du réseau non terminée · " + method);
    await pending;
    if (!outcome.ok) throw outcome.error;
  };
  await request("wallet_addEthereumChain", [{ chainId: "0x7a69", chainName: "Hardhat Local",
    rpcUrls: [rpcUrl], nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 } }]);
  if (await rpc(browser.app, "eth_chainId") !== "0x7a69") {
    await request("wallet_switchEthereumChain", [{ chainId: "0x7a69" }]);
  }
  await browser.app.bringToFront();
}

export function rpc(page, method) {
  return page.evaluate((requestMethod) => window.ethereum.request({ method: requestMethod }), method);
}

async function findNotification(browser, timeout = 16_000) {
  const prefix = browser.extensionUrl + "notification.html";
  const deadline = Date.now() + timeout;
  do {
    const popup = browser.context.pages().find((page) => !page.isClosed() && page.url().startsWith(prefix));
    if (popup) return popup;
    await delay(125);
  } while (Date.now() < deadline);
  return null;
}

async function approveConnection(browser, popup) {
  if (browser.manual) {
    console.log("ACTION MANUELLE · Autorisez les cinq comptes jetables via la fenêtre MetaMask.");
    await popup.waitForEvent("close", { timeout: 180_000 });
    return;
  }
  const accounts = Object.values(names);
  await browser.wallet.connectToDapp(accounts);
}

export async function connect(browser, role, recording) {
  const expected = browser.accounts[role];
  await browser.app.bringToFront();
  await browser.app.getByRole("button", { name: "Connecter MetaMask", exact: true }).first().click();
  const popup = await findNotification(browser);
  if (!popup) throw new Error("Demande de connexion MetaMask introuvable.");
  await popup.locator("button").filter({ hasText: /Next|Connect|Continue/i }).first().waitFor();
  await recording?.showWallet(popup, "Connexion à CivicLedger avec les comptes de démonstration.", 8);
  await approveConnection(browser, popup);
  await recording?.backToApp();
  await verifyWallet(browser, role, expected);
}

async function verifyWallet(browser, role, expected) {
  await expect(browser.app.getByRole("button", { name: addressButton(expected), exact: true })).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => lower((await rpc(browser.app, "eth_accounts"))[0]), { timeout: 16_000 }).toBe(lower(expected));
  await expect.poll(() => rpc(browser.app, "eth_chainId")).toBe("0x7a69");
  console.log("Compte vérifié · " + names[role] + " · " + expected);
}

export async function switchAccount(browser, role, recording, connected = true) {
  await browser.walletPage.bringToFront();
  await selectWalletAccount(browser.wallet, names[role]);
  if (recording) await recording.showWallet(browser.walletPage, "Compte MetaMask sélectionné · " + names[role], 5, false);
  await browser.app.bringToFront();
  await recording?.backToApp();
  if (connected) await verifyWallet(browser, role, browser.accounts[role]);
}

const confirmation = (popup) => popup.getByTestId("confirm-footer-button").or(popup.getByRole("button", { name: "Confirm", exact: true })).first();
const cancellation = (popup) => popup.getByTestId("confirm-footer-cancel-button")
  .or(popup.getByRole("button", { name: /^(Cancel|Reject)$/ })).first();

export async function authorize(browser, action, recording, { reject = false } = {}) {
  await action();
  const popup = await findNotification(browser);
  if (!popup) {
    const status = await browser.app.locator(".tx-feedback").textContent().catch(() => "");
    throw new Error("Fenêtre de transaction MetaMask absente. " + status);
  }
  const submit = reject ? cancellation(popup) : confirmation(popup);
  await submit.waitFor({ state: "visible", timeout: 20_000 });
  await recording?.showWallet(popup, reject
    ? "Refus volontaire de cette demande dans la fenêtre MetaMask."
    : "Vérification et confirmation de la transaction dans MetaMask.", 9);
  if (browser.manual) {
    console.log("ACTION MANUELLE · " + (reject ? "Refusez" : "Confirmez") + " la transaction dans MetaMask.");
    await popup.waitForEvent("close", { timeout: 180_000 });
  } else {
    const selectors = browser.wallet.notificationPage.selectors.ActionFooter;
    const legacy = popup.locator(reject ? selectors.rejectActionButton : selectors.confirmActionButton);
    if (await legacy.isVisible()) {
      if (reject) await browser.wallet.rejectTransaction();
      else await browser.wallet.confirmTransaction();
    } else {
      await submit.click();
    }
  }
  await browser.app.bringToFront();
  await recording?.backToApp();
}

