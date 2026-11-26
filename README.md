# CivicLedger

CivicLedger est une DApp universitaire de gestion des signalements urbains. Elle permet de déclarer un problème, de suivre son affectation et son traitement, d’importer un lot Excel ou CSV et de vérifier publiquement les transactions de chaque dossier.

## Démarrage sous Windows PowerShell

Prévoyez Node.js 22 LTS (22.12 ou plus) ou 24 LTS, npm et Chrome ou Edge avec MetaMask pour les écritures. Le projet a été vérifié avec Node.js 24.14.0 et npm 11.9.0. Les commandes s’exécutent à la racine du dépôt. Dans une session PowerShell qui bloque implicitement `npm.ps1`, utilisez `npm.cmd` comme ci-dessous.

**Terminal 1 — Installer et lancer le réseau**

```powershell
npm.cmd run setup
npm.cmd run chain
```

Laissez ce terminal ouvert. `setup` installe les deux espaces de travail via le lockfile npm racine. L’installation initiale accède à npm et au CDN officiel de SheetJS. Le fonctionnement local et la compilation Solidity utilisent les dépendances installées.

**Terminal 2 — Compiler, déployer et lancer le frontend**

```powershell
npm.cmd run compile
npm.cmd run deploy:local
npm.cmd run seed:local
npm.cmd run dev
```

Ouvrez [CivicLedger en local](http://127.0.0.1:5173/). Pour un registre vide, omettez `seed:local`. Le déploiement ajoute les rôles de démonstration et exporte l’adresse, l’ABI, la transaction, le bloc et la configuration dans `deployments/localhost.json` et `frontend/public/deployment.json`. Après un redémarrage du nœud, relancez `deploy:local`, puis `seed:local` si nécessaire. L’état de Hardhat est en mémoire. Seed vérifie que le déploiement actif est vide avant d’écrire.

**Terminal 3 — Vérifier le projet**

```powershell
npm.cmd run test
npm.cmd run build
```

Les suites peuvent aussi être exécutées avec `npm.cmd run test:contract` et `npm.cmd run test:frontend`. Elles s’exécutent sans nœud Hardhat externe. Le build Vite est produit dans `frontend/dist`. Pour le servir, sélectionnez un serveur HTTP local avec fallback SPA. Un build destiné à un autre déploiement doit embarquer le manifeste correspondant.

## MetaMask

| Paramètre | Valeur |
| --- | --- |
| Nom | Hardhat Local |
| URL RPC | `http://127.0.0.1:8545` |
| ID de chaîne | `31337` |
| Devise | `ETH` |

Utilisez un profil de navigateur dédié à Hardhat. Dans MetaMask, importez les comptes de test avec les clés affichées par **votre** terminal Hardhat, puis sélectionnez le compte requis.

| Index Hardhat | Compte | Adresse publique |
| --- | --- | --- |
| 16 | Administration | `0x2546BcD3c84621e976D8185a91A922aE77ECEc30` |
| 19 | Municipalité | `0x8626f6940E2eb28930eFb4CeF49B2d1F2C9C1199` |
| 0 | Citizen01 | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
| 2 | UrbanTeam01 | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` |
| 5 | UrbanTeam02 | `0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc` |

La consultation publique fonctionne sans portefeuille. L’interface lit les droits par `hasRole` sur le contrat. Pour changer de rôle, sélectionnez un autre compte dans MetaMask ou utilisez **Changer de compte** dans le menu du portefeuille de CivicLedger. Si MetaMask affiche plusieurs comptes, sélectionnez celui à utiliser dans la demande de connexion.

## Import Excel et CSV

Ouvrez **Importer un fichier** avec le compte municipal. Le fichier reste dans le navigateur pendant la lecture et la validation. Sélectionnez les lignes admissibles, vérifiez les lots et le gaz estimé, puis signez chaque transaction. Les résultats indiquent les hashes et les lignes restantes après une interruption.

- [Classeur valide](data/urban_issues.xlsx) et [CSV valide](data/urban_issues.csv) avec 15 signalements fictifs.
- [Classeur mixte](data/urban_issues_invalid.xlsx) et [CSV mixte](data/urban_issues_invalid.csv) avec doublon, champs manquants, valeurs invalides et une ligne admissible.
- Le préfixe `CITY-LIVE-` est réservé aux déclarations directes. L’identifiant d’import est normalisé en majuscules. Les dates acceptées sont les dates Excel ou ISO. Les heures ISO utilisent un fuseau explicite. Un import commence au statut `Reported`.
- `reportedBy` et `assignedTo` sont des références sources facultatives. L’adresse de l’émetteur vient de la transaction et l’affectation nécessite une transaction municipale ultérieure.

## Architecture

React, Vite, TypeScript, Tailwind CSS et composants shadcn/ui assurent l’interface. React Router gère la navigation, TanStack Query les lectures, React Hook Form et Zod le formulaire citoyen. SheetJS lit les fichiers et Recharts affiche les données du contrat. Ethers sépare les lectures directes JSON-RPC et les écritures signées avec MetaMask. Hardhat exécute Solidity et OpenZeppelin AccessControl sur le réseau local.

| Dossier | Contenu |
| --- | --- |
| `blockchain/` | Contrat, configuration Hardhat, déploiement, seed et tests |
| `frontend/` | Application React, composants, accès au contrat, fonctions métier et tests |
| `data/` | Jeux de données fictifs |
| `deployments/` | Manifeste généré pour le réseau actif |
| `docs/` | Architecture, sécurité, matrice d’exigences et démonstration |

## Dépannage

| Symptôme | Action |
| --- | --- |
| Registre indisponible | Vérifiez le terminal Hardhat, relancez `npm.cmd run deploy:local`, puis cliquez sur **Réessayer**. |
| Mauvais réseau ou absence de permission | Sélectionnez Hardhat Local, basculez vers le compte de démonstration prévu et vérifiez l’adresse affichée. |
| Nonce incorrect après redémarrage | Déployez de nouveau. Dans le profil MetaMask dédié, effacez l’activité et les données de nonce du compte si MetaMask présente encore le nonce précédent. |
| Solde insuffisant | Choisissez un compte préfinancé affiché par le nœud Hardhat. |
| Port 8545 ou 5173 occupé | Identifiez et arrêtez votre ancienne instance locale avant de redémarrer. |
| Compilation en environnement verrouillé | Donnez à Hardhat un profil de configuration utilisateur accessible. Le compilateur est fourni par le paquet `solc` verrouillé. |

Le réseau est destiné à la démonstration locale et les données sont publiques pour quiconque a accès au RPC. Utilisez des informations et des comptes fictifs.

Consultez [l’architecture](docs/ARCHITECTURE.md), [la sécurité](docs/SECURITY.md), [la matrice des exigences](docs/REQUIREMENTS.md) et [le scénario de démonstration](docs/DEMONSTRATION.md).
