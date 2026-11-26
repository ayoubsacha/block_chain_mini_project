import assert from "node:assert/strict";
import { join } from "node:path";
import { expect } from "@playwright/test";
import { addressButton, authorize, connect, rpc, switchAccount } from "../wallet.mjs";
import { origin, root } from "../paths.mjs";
import { same, verifyHistory, verifyImport, verifySecurity } from "./registry.mjs";

const field = {
  location: "Avenue Mohammed V, Tanger",
  description: "Un lampadaire ne fonctionne plus, réduisant la visibilité des piétons pendant la nuit.",
  start: "Diagnostic du système d'éclairage public en cours.",
  resolve: "Remplacement du composant LED défectueux et vérification du fonctionnement du lampadaire.",
  close: "Intervention vérifiée et validée par le service municipal.",
};
const validIds = ["CITY-2026-001", "CITY-2026-002", "CITY-2026-003", "CITY-2026-004"];

export async function runScenario(environment, browser, video) {
  const { contract, deployment } = environment;
  const page = browser.app;
  const heading = (name) => page.getByRole("heading", { name, exact: true }).last();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const link = (name) => page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link", { name, exact: true });
  const modal = () => page.getByRole("dialog");
  const show = (name) => expect(heading(name)).toBeVisible({ timeout: 25_000 });
  const exact = (text) => page.getByText(text, { exact: true });
  const click = async (target) => {
    await expect(target).toBeVisible({ timeout: 25_000 });
    await target.scrollIntoViewIfNeeded();
    if (video.enabled) {
      const point = await target.boundingBox();
      if (point) await page.mouse.move(point.x + point.width / 2, point.y + point.height / 2, { steps: 8 });
    }
    await target.click();
  };
  const go = async (name, title = name) => { await click(link(name)); await show(title); };
  const top = () => page.evaluate(() => window.scrollTo(0, 0));
  const dismiss = async () => {
    const control = button("Fermer la notification");
    if (await control.isVisible()) await click(control);
  };
  const showStatus = async (status) => {
    await expect(page.locator(".lifecycle [aria-current='step']")).toContainText(status, { timeout: 25_000 });
  };
  const signDialog = () => authorize(browser,
    () => click(modal().getByRole("button", { name: "Confirmer dans MetaMask", exact: true })), video);
  const reportLink = (label) => page.getByRole("link", { name: "Ouvrir " + label, exact: true });
  const openDetail = async (label) => { await click(reportLink(label)); await show(label); };
  const upload = (name) => page.getByLabel("Fichier Excel ou CSV").setInputFiles(join(root, "data", name));
  const options = { timeout: 25_000 };
  const accounts = deployment.accounts;

  await show("Vue d’ensemble");
  await expect(reportLink("CITY-LIVE-8")).toBeVisible(options);
  await video.begin();
  await video.chapter("01 · Introduction", "CivicLedger — Plateforme décentralisée de gestion des services urbains.", 11);
  await go("Signalements");
  await expect(reportLink("CITY-LIVE-8")).toBeVisible(options);
  await video.hold(11, "Le registre public présente les signalements conservés par un smart contract Ethereum.");

  await video.chapter("02 · Déclaration citoyenne", "Citizen01 connecte son portefeuille de développement.", 6);
  await connect(browser, "citizen", video);
  await go("Mes signalements");
  await expect(reportLink("CITY-LIVE-8")).toBeVisible(options);
  await video.capture("01-tableau-citoyen");
  await video.hold(9, "L’espace citoyen affiche les dossiers soumis par l’adresse connectée.");
  await click(page.locator("main").getByRole("link", { name: "Nouveau signalement", exact: true }));
  await show("Nouveau signalement");
  await page.getByLabel("Catégorie").selectOption("0");
  await page.getByLabel("Localisation").fill(field.location);
  await page.getByLabel("Description", { exact: true }).fill(field.description);
  await page.getByLabel("Priorité").selectOption("2");
  await video.capture("02-declaration");
  await video.hold(11, "Déclaration d’un lampadaire défectueux, priorité élevée, avenue Mohammed V à Tanger.");
  await click(button("Vérifier avant l’envoi"));
  await video.hold(6, "Le récapitulatif reprend les champs validés du formulaire.");
  const id = await contract.getIssueCount() + 1n;
  const label = "CITY-LIVE-" + id;
  await authorize(browser, () => click(modal().getByRole("button", { name: "Signer dans MetaMask", exact: true })), video);
  await show(label);
  const createdHash = await verifyHistory(environment, id, 0, accounts.citizen, null, 0, "", 0);
  const report = await contract.getIssue(id);
  assert.equal(report.location, field.location);
  assert.equal(report.description, field.description);
  assert.equal(report.issueType, 0n);
  assert.equal(report.priority, 2n);
  await expect(page.getByTitle(createdHash)).toBeVisible();
  await video.hold(9, "Le reçu confirmé fournit le hash de création. Le dossier porte l’identifiant " + label + ".");
  await click(page.getByRole("link", { name: "Ouvrir le signalement", exact: true }));
  await show(label);
  await showStatus("Signalé");
  await expect(page.getByTitle(accounts.citizen).first()).toBeVisible(options);
  await dismiss();
  await video.hold(9, "Le dossier affiche le statut Signalé, le déclarant et l’horodatage d’inscription.");

  await video.chapter("03 · Affectation municipale", "Le compte Municipality dispose des permissions d’affectation.", 6);
  await switchAccount(browser, "municipality", video);
  await go("Tableau municipal");
  await expect(page.locator(".metric").filter({ hasText: "Total des dossiers" }).locator("strong")).toHaveText(String(id), options);
  await expect(heading("Répartition par statut")).toBeVisible(options);
  await expect(heading("Répartition par priorité")).toBeVisible(options);
  await video.capture("03-tableau-municipal");
  await video.hold(8, "Le tableau de bord calcule les volumes et les statuts à partir des données du contrat.");
  await heading("Répartition par priorité").scrollIntoViewIfNeeded();
  await video.hold(8, "La répartition par priorité regroupe les signalements selon les quatre niveaux enregistrés.");
  await go("Gestion des dossiers");
  await page.getByLabel("Rechercher un signalement").fill(label);
  await video.hold(6, "Le nouveau dossier est retrouvé par son identifiant unique dans la table de gestion.");
  await openDetail(label);
  await click(button("Affecter une équipe"));
  await modal().getByRole("combobox", { name: "Équipe technique" }).selectOption(accounts.team1);
  await video.capture("04-affectation-equipe");
  await video.hold(7, "UrbanTeam01 correspond à l’Équipe Éclairage enregistrée dans le contrat.");
  await signDialog();
  const assignedHash = await verifyHistory(environment, id, 1, accounts.municipality, 0, 1, "", 2);
  await showStatus("Affecté");
  same((await contract.getIssue(id)).assignedTeam, accounts.team1);
  await expect(page.getByText("Équipe Éclairage", { exact: true }).first()).toBeVisible(options);
  await dismiss();
  await video.hold(8, "L’affectation confirmée inscrit l’adresse de l’équipe et le statut Affecté.");

  await video.chapter("04 · Intervention technique", "UrbanTeam01 retrouve l’intervention affectée à son adresse.", 6);
  await switchAccount(browser, "team1", video);
  await go("Interventions");
  await expect(reportLink(label)).toBeVisible(options);
  await video.hold(8, "La liste de l’équipe est filtrée à partir de l’adresse d’affectation du contrat.");
  await openDetail(label);
  await click(button("Démarrer l’intervention"));
  await modal().getByRole("textbox").fill(field.start);
  await video.hold(7, "L’équipe signe le démarrage avec un commentaire de diagnostic.");
  await signDialog();
  const startHash = await verifyHistory(environment, id, 2, accounts.team1, 1, 2, field.start);
  await showStatus("En cours");
  await dismiss();
  await video.capture("05-intervention-en-cours");
  await video.hold(8, "Le dossier passe à En cours après confirmation. Le diagnostic entre dans l’historique.");
  await click(button("Résoudre le dossier"));
  await modal().getByRole("textbox").fill(field.resolve);
  await video.hold(7, "La résolution contient la réparation effectuée et la vérification du lampadaire.");
  await signDialog();
  const resolvedHash = await verifyHistory(environment, id, 3, accounts.team1, 2, 3, field.resolve);
  await showStatus("Résolu");
  await dismiss();
  await video.hold(8, "Le contrat accepte la résolution signée par l’équipe affectée.");

  await video.chapter("05 · Clôture municipale", "Le service municipal vérifie le résultat de l’intervention.", 6);
  await switchAccount(browser, "municipality", video);
  await click(button("Clôturer le dossier"));
  await modal().getByRole("textbox").fill(field.close);
  await video.hold(8, "La clôture requiert le rôle municipal et un commentaire de contrôle.");
  await signDialog();
  const closedHash = await verifyHistory(environment, id, 4, accounts.municipality, 3, 4, field.close);
  await showStatus("Clôturé");
  await dismiss();
  await top();
  await video.capture("06-cycle-cloture");
  await video.hold(9, "Cycle complet · Signalé, Affecté, En cours, Résolu, Clôturé.");

  await video.chapter("06 · Traçabilité blockchain", "L’historique conserve chaque opération depuis la déclaration.", 7);
  await page.locator(".timeline li").first().scrollIntoViewIfNeeded();
  for (const event of [field.start, field.resolve, field.close]) await expect(exact(event)).toBeAttached(options);
  assert.equal(await page.locator("ol.timeline > li").count(), 5);
  const timeline = page.locator("ol.timeline > li");
  await timeline.nth(1).scrollIntoViewIfNeeded();
  await video.hold(9, "Les entrées associent le changement de statut à un acteur, un horodatage et un bloc.");
  await timeline.last().scrollIntoViewIfNeeded();
  await video.hold(9, "Les commentaires de démarrage, de résolution et de clôture restent consultables.");
  await click(timeline.last().getByRole("button", { name: /0x/ }).first());
  await expect(modal().getByText("Gaz consommé", { exact: true })).toBeVisible(options);
  await expect(modal().getByTitle(closedHash)).toBeVisible();
  await video.hold(10, "Le détail du reçu est lu par JSON-RPC. Il affiche le hash complet et le gaz consommé.");
  await click(modal().getByRole("button", { name: "Fermer", exact: true }).last());
  await go("Registre d’audit");
  await page.getByLabel("Filtrer par identifiant").fill(label);
  await expect(page.locator("tbody tr")).toHaveCount(5, options);
  await video.capture("09-audit-blockchain");
  await video.hold(10, "Le registre retrouve les cinq opérations, chacune avec sa transaction et son bloc.");

  await video.chapter("07 · Consultation publique", "La session applicative se termine. Le registre reste consultable.", 6);
  await click(button(addressButton(accounts.municipality)));
  await click(button("Déconnecter la session"));
  await expect(button("Connecter MetaMask")).toBeVisible();
  await go("Signalements");
  await page.getByLabel("Rechercher un signalement").fill(label);
  await openDetail(label);
  await showStatus("Clôturé");
  await expect(page.getByText("Équipe Éclairage", { exact: true }).first()).toBeVisible(options);
  await expect(button("Clôturer le dossier")).toHaveCount(0);
  await video.hold(9, "Le visiteur retrouve le statut et l’équipe par une lecture JSON-RPC publique.");
  await click(page.locator("ol.timeline > li").first().getByRole("button", { name: /0x/ }).first());
  await expect(modal().getByTitle(createdHash)).toBeVisible(options);
  await video.hold(9, "Le reçu de création et l’historique sont accessibles sans session MetaMask.");
  await click(modal().getByRole("button", { name: "Fermer", exact: true }).last());

  await video.chapter("08 · Import Excel", "La municipalité charge un classeur de démonstration depuis le navigateur.", 6);
  await connect(browser, "municipality", video);
  await go("Importer un fichier", "Importer des signalements");
  await upload("urban_issues.xlsx");
  await expect(exact("15 lignes · 15 valides · 0 invalides · 0 sélectionnées")).toBeVisible(options);
  await video.hold(10, "SheetJS lit les neuf colonnes du classeur. Les dates, valeurs et identifiants sont vérifiés.");
  for (let row = 2; row <= 5; row++) await page.getByLabel("Sélectionner la ligne " + row, { exact: true }).check();
  await video.capture("07-apercu-excel");
  await video.hold(9, "Quatre lignes valides sont sélectionnées individuellement.");
  await click(button("Préparer la confirmation"));
  await expect(modal().getByText("Gaz total estimé", { exact: true })).toBeVisible(options);
  await video.hold(8, "L’assistant estime le gaz et demande une transaction pour le lot sélectionné.");
  const baseline = await contract.getIssueCount();
  const signImport = () => click(modal().getByRole("button", { name: "Signer les lots", exact: true }));
  await authorize(browser, signImport, video, { reject: true });
  await expect(exact("Annulé")).toBeVisible(options);
  assert.equal(await contract.getIssueCount(), baseline);
  await video.hold(6, "Un refus dans MetaMask laisse le compteur du contrat inchangé. Les lignes sont encore disponibles.");
  await dismiss();
  await click(button("Revérifier et réessayer"));
  await authorize(browser, signImport, video);
  const imported = await verifyImport(environment, validIds, baseline, accounts.municipality);
  await expect(exact("4 lignes confirmées · 0 à revérifier")).toBeVisible(options);
  for (const { identifier, id: importedId } of imported) {
    await expect(page.getByRole("link", { name: identifier + " · #" + importedId, exact: true })).toBeVisible(options);
  }
  await dismiss();
  await video.hold(11, "Le résultat affiche les identifiants attribués et le véritable hash de la transaction.");
  await click(button("Détails RPC"));
  await expect(modal().getByTitle(imported[0].hash)).toBeVisible(options);
  await video.hold(6, "Les quatre dossiers sont rattachés au même reçu de transaction atomique.");
  await click(modal().getByRole("button", { name: "Fermer", exact: true }).last());
  await go("Tableau municipal");
  await expect(page.locator(".metric").filter({ hasText: "Total des dossiers" }).locator("strong")).toHaveText(String(baseline + BigInt(validIds.length)), options);
  await video.hold(9, "Le tableau municipal lit le nouveau compteur du registre · quatre dossiers supplémentaires.");

  await video.chapter("09 · Validation du classeur invalide", "Un classeur mixte contient six lignes invalides et une ligne valable.", 6);
  await go("Importer un fichier", "Importer des signalements");
  await upload("urban_issues_invalid.xlsx");
  await expect(exact("7 lignes · 1 valide · 6 invalides · 0 sélectionnées")).toBeVisible(options);
  await expect(page.locator('input[type="checkbox"]:disabled')).toHaveCount(6);
  await video.capture("08-validation-excel-invalide");
  await video.hold(10, "L’aperçu signale les doublons, les champs manquants, les dates, priorités et statuts invalides.");
  const admissible = page.getByLabel("Sélectionner la ligne 8", { exact: true });
  await admissible.check();
  await expect(exact("7 lignes · 1 valide · 6 invalides · 1 sélectionnée")).toBeVisible();
  await video.hold(8, "La ligne valide reste sélectionnable. Le contrat refait les contrôles lorsqu’un lot est signé.");

  await video.chapter("10 · Autorisations et rejets", "Les permissions proviennent du smart contract.", 6);
  await switchAccount(browser, "citizen", video);
  assert.equal(await link("Tableau municipal").count(), 0);
  await page.evaluate(() => {
    history.pushState({}, "", "/municipalite");
    dispatchEvent(new PopStateEvent("popstate"));
  });
  await expect(exact("Accès réservé")).toBeVisible(options);
  await video.hold(8, "Citizen01 ne dispose pas du rôle municipal. L’accès direct à cet écran est refusé.");
  await switchAccount(browser, "team2", video);
  await go("Interventions");
  await expect(page.getByRole("link", { name: /Ouvrir CITY-LIVE-/ }).first()).toBeVisible(options);
  assert.equal(await reportLink(label).count(), 0);
  await video.hold(8, "UrbanTeam02 consulte ses propres dossiers. Le dossier affecté à UrbanTeam01 est absent.");
  await go("Signalements");
  await page.getByLabel("Rechercher un signalement").fill(label);
  await openDetail(label);
  await expect(page.getByRole("heading", { name: "Actions disponibles" })).toHaveCount(0);
  await video.hold(7, "UrbanTeam02 peut consulter la fiche publique sans disposer des actions d’intervention.");
  const security = await verifySecurity(environment, id, validIds[0]);
  await video.evidence("Rejets vérifiés par le smart contract", "Appels réels au nœud local depuis les adresses de démonstration.", security.text);
  await video.hold(17, "Quatre appels RPC renvoient les erreurs Solidity attendues. L’état du registre reste intact.");
  await video.backToApp();

  await video.chapter("11 · Tests automatisés Solidity", "Exécution de la suite Hardhat sur une chaîne de test indépendante.", 5);
  const testOutput = await environment.rerunContractTests();
  assert.match(testOutput, /\b\d+ passing\b/);
  const visibleLog = ["> hardhat test", ...testOutput.split("\n").filter((line) => line.trim() && !line.startsWith(">"))].join("\n");
  await video.evidence("Tests automatisés · UrbanIssueRegistry", "Sortie réelle de Hardhat", visibleLog, "10-tests-solidity");
  await video.hold(19, "Création, unicité, rôles, cycle, audit, événements, import, doublons et annulation atomique.");
  await video.backToApp();

  await go("Vue d’ensemble");
  await expect(page.locator(".metric").filter({ hasText: "Signalements" }).first()).toBeVisible(options);
  await video.chapter("12 · Conclusion", "Le système permet la gestion complète du cycle de vie des signalements urbains, avec contrôle d'accès, import de données et traçabilité vérifiable sur la blockchain.", 15);
  assert.equal(new URL(page.url()).origin, origin);
  const testSummary = testOutput.split("\n").find((line) => /\d+ passing/.test(line)).trim();
  console.log("Bilan E2E · dossier " + label + " · 5 reçus de cycle · " + imported.length + " imports · 4 rejets RPC · " + testSummary);
  return {
    network: 31337, address: deployment.address,
    issue: label, histories: [createdHash, assignedHash, startHash, resolvedHash, closedHash],
    imported, finalCount: String(await contract.getIssueCount()), errors: security.errors, testSummary,
  };
}

