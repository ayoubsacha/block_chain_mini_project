# Matrice de traçabilité

Source de référence universitaire : *Mini-Projet Smart City & Blockchain*, 3 pages, sections 2 et 4–7. Le cahier des charges CivicLedger complète ces exigences avec les rôles, le cycle strict, les dates distinctes et les contrôles d’import.

| Référence | Exigence | Implémentation et preuve | Statut |
| --- | --- | --- | --- |
| §2, §4.1 | Déclarer, identifier et lire un signalement | `UrbanIssueRegistry.sol` · `createIssue`, `getIssue`, `getIssues`, `getIssueByExternalId` · tests de création, unicité et pagination dans `blockchain/test/UrbanIssueRegistry.ts` | Vérifié |
| §2, §4.1 | Affecter une équipe et appliquer les cinq statuts | `assignTeam`, `updateStatus` et `IssueActions.tsx` · tests des transitions et révocation · parcours dans le navigateur | Vérifié |
| §4.1, §4.4 | Historique et événements des opérations, date de création, statuts, équipe, commentaire et acteur | `getIssueHistory`, `addInterventionComment`, `IssueHistoryRecorded`, `AuditViews.tsx` · tests des événements, acteurs, index et horodatage, vérification des métadonnées RPC | Vérifié |
| §4.2 | Connexion wallet et formulaire de création | `WalletProvider.tsx`, `Report.tsx`, `TransactionProvider.tsx` · parcours navigateur avec adaptateur de test EIP-1193 sur Hardhat · procédure manuelle avec MetaMask | Flux EIP-1193 vérifié. Fenêtre de l’extension MetaMask à reproduire. |
| §4.2 | Consultation publique sans wallet et gestion municipale | `Explore.tsx`, `IssueDetails.tsx`, `Dashboards.tsx`, `IssueActions.tsx` · parcours public, municipal et technique · tests de visibilité | Vérifié |
| §4.3 | Lecture locale Excel et CSV, aperçu et validation des champs | `parser.worker.ts`, `validation.ts`, `ImportPage.tsx` · tests dates, formules, champs, tailles et doublons · aperçu du classeur mixte | Vérifié |
| §4.3 | Sélection des lignes et inscription sur blockchain | `ImportPage.tsx`, `batches.ts`, `importIssues` · tests d’autorisation, limite et atomicité · navigateur avec interruption et reprise | Vérifié |
| §5 | Neuf colonnes exactes du fichier `urban_issues.xlsx` | `data/urban_issues.xlsx`, équivalent CSV, fichiers mixtes XLSX/CSV · test comparatif des 15 lignes normalisées | Vérifié |
| §6 | Solidity/Hardhat, React/Vite, ethers, SheetJS, MetaMask, réseau local | Manifestes npm et lockfile, configuration Hardhat, lecture et écriture EIP-1193 · compilation, déploiement et build | Vérifié sur Hardhat Local |
| §6 | Événements Solidity, erreurs de transaction et données fictives | Événements du registre, `transaction-errors.ts`, `seed.ts`, fixtures · suites Solidity et frontend | Vérifié |
| §7 | Code Solidity, tests, frontend, classeur test et README | Sources dans `blockchain/` et `frontend/`, jeux de données sous `data/`, procédure PowerShell dans le README | Livré |
| §7 | Adresse du contrat déployé | Manifeste généré par `deploy.ts` et adresse de validation dans le scénario de démonstration | Livré |
| §7 | Captures et vidéo du système | Dix captures dans `docs/screenshots/`, vidéo du parcours automatisé et scénario MetaMask dans `docs/DEMONSTRATION.md` | Livré |

La vérification couvre les quatre parties du sujet universitaire et l’extension CivicLedger pour les espaces citoyen, municipal, équipe et administration. Les statistiques et captures utilisent les données du contrat local. Le parcours couvre un refus d’opération privilégiée depuis le compte citoyen et la reprise d’un import après le refus du second lot.
