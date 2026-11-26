# Démonstration en cours

Le parcours vérifié le 26 novembre 2026 a utilisé le registre `0xB7f8BC63BbcaD18155201308C8f3540b07f84F5e`, déployé au bloc 60 de Hardhat Local (31337). Un nouveau lancement du nœud requiert un déploiement. L’adresse active est indiquée dans `deployments/localhost.json`.

## Préparer la session

1. Dans trois terminaux PowerShell, suivez la procédure du [README](../README.md). Laissez Hardhat et Vite actifs. Le jeu seed ajoute huit dossiers de statuts différents.
2. Dans un profil MetaMask réservé au développement, configurez Hardhat Local à `http://127.0.0.1:8545`, chaîne `31337`, devise `ETH`.
3. Importez les comptes 16, 19, 0, 2 et 5 à partir des clés affichées par votre nœud. Les adresses attendues figurent dans le [README](../README.md#metamask) et la sortie du déploiement. Gardez les clés hors du champ de capture ou de vidéo.

## Parcours principal

| Étape | Compte | Action et résultat à vérifier |
| --- | --- | --- |
| Consultation | Aucun | Ouvrez l’accueil et le registre. Les dossiers seed sont visibles en lecture publique. Recherchez un ID ou filtrez par priorité. |
| Déclaration | Citizen01, index 0 | Créez un signalement d’éclairage au « Passage des Églantiers », priorité **Élevée**. Prévisualisez, signez et ouvrez le nouveau `CITY-LIVE-`. Vérifiez le statut **Signalé**, la date et l’adresse réelle. |
| Autorisation refusée | Citizen01, index 0 | Vérifiez l’absence d’action d’affectation et ouvrez directement `/municipalite`. L’accès est réservé. Le cas de refus d’une affectation directe est couvert par le test Solidity « assigns only active registered teams and only from the municipality ». |
| Affectation | Municipalité, index 19 | Ouvrez **Tableau municipal**, puis le dossier depuis **Gestion des dossiers**. Choisissez **Affecter une équipe**, sélectionnez UrbanTeam01 et confirmez. Le statut devient **Affecté**. |
| Intervention | UrbanTeam01, index 2 | Ouvrez **Interventions** et le nouveau dossier. Démarrez, ajoutez un commentaire de diagnostic, puis résolvez avec une note de réparation. |
| Cloisonnement | UrbanTeam02, index 5 | Ouvrez le même dossier par le registre public. Les actions techniques restent masquées pour cette adresse. |
| Clôture | Municipalité, index 19 | Clôturez avec un commentaire de contrôle. Vérifiez les six entrées de l’historique et les hashes. |
| Audit | Aucun | Déconnectez la session applicative. Dans **Registre d’audit**, filtrez par l’identifiant. Ouvrez **Détails RPC** et vérifiez l’acteur, le bloc et le gaz. |
| Administration | Administration, index 16 | Consultez le rôle d’une équipe. Enregistrez une équipe fictive sur un compte de développement disponible. Attribuez, puis révoquez un rôle de municipalité sur ce compte. |

## Import et reprise

1. Reconnectez `Municipalité` et ouvrez **Importer un fichier**. Chargez [le classeur mixte](../data/urban_issues_invalid.xlsx). L’aperçu doit afficher sept lignes, dont une admissible et six invalides. Vérifiez les motifs et l’impossibilité de sélectionner les lignes invalides.
2. Utilisez **Changer de fichier** et chargez [le classeur valide](../data/urban_issues.xlsx). Après validation, sélectionnez les 15 lignes et ouvrez la confirmation. Le contrat impose 10 lignes maximum par lot.
3. Signez le premier lot, puis refusez le second dans MetaMask. L’assistant affiche le hash du lot confirmé et les cinq lignes restantes. Utilisez **Revérifier et réessayer** et signez le lot restant.
4. Chargez [le CSV équivalent](../data/urban_issues.csv). Les 15 identifiants doivent apparaître comme déjà enregistrés. Ouvrez un dossier importé dans le registre et vérifiez **Signalé**, la date source, le portefeuille municipal et la suggestion d’équipe.

## Captures et enregistrement

La [vidéo du parcours](demonstration.webm) enregistre l’application et de vraies transactions Hardhat à partir des comptes de développement. Le navigateur automatisé utilise un adaptateur EIP-1193 de test pour connecter, faire accepter ou refuser les demandes de signature. La fenêtre de l’extension MetaMask se vérifie avec le parcours manuel ci-dessus.

| Capture | Écran |
| --- | --- |
| [01](screenshots/01-accueil.png) | Accueil en lecture publique |
| [02](screenshots/02-formulaire-citoyen.png) | Formulaire citoyen |
| [03](screenshots/03-tableau-municipal.png) | Tableau municipal |
| [04](screenshots/04-affectation-equipe.png) | Affectation d’une équipe autorisée |
| [05](screenshots/05-tableau-equipe.png) | Espace de l’équipe technique |
| [06](screenshots/06-validation-excel.png) | Aperçu et erreurs du classeur mixte |
| [07](screenshots/07-confirmation-import.png) | Estimation et confirmation de l’import |
| [08](screenshots/08-historique-cloture.png) | Historique complet du dossier clôturé |
| [09](screenshots/09-registre-audit.png) | Audit public du dossier |
| [10](screenshots/10-tests-solidity.png) | Sortie Hardhat des 14 tests réussis |

Pour filmer la véritable extension MetaMask, démarrez l’enregistreur de votre système après l’import des comptes de test. Enregistrez les parcours ci-dessus, en incluant la fenêtre de confirmation MetaMask sans afficher ses écrans de récupération ou d’export. Terminez par `npm.cmd run test:contract` dans le terminal et conservez sa sortie.
