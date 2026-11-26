# Architecture de CivicLedger

Le registre Solidity est la source des dossiers, des rôles, des équipes et de l’historique. Le navigateur utilise une connexion JSON-RPC publique pour la consultation et un signataire MetaMask pour les mutations. La configuration exportée par Hardhat associe l’adresse et l’ABI au bloc de déploiement.

## Composants

```mermaid
flowchart LR
    Viewer[Visiteur] --> UI[React et React Router]
    Operator[Utilisateur connecté] --> UI
    UI --> Query[TanStack Query]
    UI --> Import[Worker SheetJS]
    Import --> UI
    Query --> RPCEthers[Ethers JsonRpcProvider]
    UI --> Tx[Gestionnaire de transactions]
    Tx --> Wallet[Ethers BrowserProvider et MetaMask]
    RPCEthers --> Hardhat[Hardhat Local]
    Wallet --> Hardhat
    Hardhat --> Contract[UrbanIssueRegistry]
    Contract --> Access[OpenZeppelin AccessControl]
    Deploy[Script de déploiement] --> Hardhat
    Deploy --> Config[Manifeste et ABI]
    Config --> UI
```

Le frontend est organisé en `app`, `components`, `features`, `pages`, `hooks`, `services`, `contracts`, `types` et `utils`. Les routes publiques partagent les mêmes appels paginés que les vues de travail. Un contrôle de santé vérifie la chaîne, le bytecode et le reçu de déploiement. Une mutation obtient un signataire pour le compte actif et rafraîchit les requêtes après un reçu confirmé.

## Contrat et données

| État | Structure | Responsabilité |
| --- | --- | --- |
| Dossiers | `mapping(uint256 => Issue)` + compteur monotone | Identifiant canonique commençant à 1, catégorie, localisation, description, priorité, dates source et bloc, déclarant effectif, références source, équipe et statut |
| Identifiants externes | `mapping(bytes32 => uint256)` | Recherche et unicité des identifiants importés. Le domaine `CITY-LIVE-` est réservé aux identifiants d’affichage des créations manuelles |
| Audit | `mapping(uint256 => HistoryEntry[])` | Entrées append-only indexées avec action, acteur, statuts, commentaire, équipe et horodatage |
| Équipes | Catalogue par adresse et tableau d’énumération | Nom fictif et rôle actif lu au moment de la consultation |
| Autorisations | OpenZeppelin AccessControl | Administration des rôles avec protection du dernier administrateur |

Les résultats de liste utilisent un offset commençant à zéro et des pages de 1 à 50. Le contrat vérifie les identifiants, les longueurs UTF-8, les dates, les énumérations, les équipes actives et les transitions. Un lot contient au maximum 10 entrées.

| Acteur | Permissions |
| --- | --- |
| Visiteur | Lecture publique du contrat et du registre d’audit |
| Wallet connecté | Permissions de lecture et création manuelle |
| `MUNICIPALITY_ROLE` | Affectation, démarrage, résolution, commentaires d’intervention, clôture et import |
| `TEAM_ROLE` | Démarrage, résolution et commentaires des dossiers affectés à cette adresse avec rôle actif |
| `DEFAULT_ADMIN_ROLE` | Enregistrement des équipes, attribution et révocation des rôles |

Les rôles sont cumulables. Le rôle administrateur seul ne confère aucune permission d’intervention.

```mermaid
stateDiagram-v2
    [*] --> Reported: Création ou import
    Reported --> Assigned: Affectation municipale
    Assigned --> InProgress: Équipe assignée ou municipalité
    InProgress --> Resolved: Équipe assignée ou municipalité avec commentaire
    Resolved --> Closed: Municipalité avec commentaire
    Closed --> [*]
```

### Création

```mermaid
sequenceDiagram
    actor Citizen as Citoyen
    participant UI as Application
    participant Wallet as MetaMask
    participant Chain as UrbanIssueRegistry
    Citizen->>UI: Remplit et valide le formulaire
    UI->>Chain: Lit l’heure du réseau et estime le gaz
    UI->>Wallet: Demande la signature de createIssue
    Wallet->>Chain: Soumet la transaction
    Chain->>Chain: Valide les champs, attribue un ID et écrit l’historique
    Chain-->>UI: Reçu, IssueCreated et IssueHistoryRecorded
    UI-->>Citizen: Identifiant et accès à la fiche
```

### Intervention

```mermaid
sequenceDiagram
    actor City as Municipalité
    actor Team as Équipe affectée
    participant Meta as MetaMask
    participant Chain as UrbanIssueRegistry
    City->>Meta: Signe l’affectation
    Meta->>Chain: assignTeam
    Team->>Meta: Signe le démarrage
    Meta->>Chain: updateStatus InProgress
    Team->>Meta: Signe un commentaire et la résolution
    Meta->>Chain: addInterventionComment puis updateStatus Resolved
    City->>Meta: Signe la clôture avec commentaire
    Meta->>Chain: updateStatus Closed
    Chain-->>City: Reçu confirmé et audit public
```

### Import

```mermaid
sequenceDiagram
    actor City as Municipalité
    participant UI as Assistant
    participant Sheet as Worker SheetJS
    participant Wallet as MetaMask
    participant Chain as UrbanIssueRegistry
    City->>UI: Dépose un fichier
    UI->>Sheet: Transfère les octets
    Sheet-->>UI: Lignes normalisées et erreurs par ligne
    UI->>Chain: Vérifie l’unicité et les limites
    City->>UI: Sélectionne les lignes
    UI->>Chain: Estime chaque lot
    loop Pour chaque lot sélectionné
        UI->>Chain: Revérifie les identifiants
        UI->>Wallet: Demande la signature d’import
        Wallet->>Chain: importIssues
        Chain->>Chain: Valide puis inscrit le lot de façon atomique
        Chain-->>UI: Reçu et événements
    end
    UI-->>City: Résultats et options de reprise
```

## Choix techniques

Les listes et indicateurs se calculent à partir de lectures paginées. Les filtres s’appliquent côté navigateur après chargement. Le dashboard trace les réponses du contrat, avec la date source pour le graphique d’activité et le statut courant pour les répartitions. Le coût d’inventaire et les journaux progressent avec la taille du réseau, ce qui convient au périmètre de démonstration.

`IssueHistoryRecorded` porte un identifiant de dossier et un index stables. Le détail rapproche ce journal de chaque entrée du stockage. Au niveau global, le registre d’audit lit ces événements et l’horodatage des blocs. Les hashes sont issus des journaux et reçus JSON-RPC. Le drapeau `hasPreviousStatus` marque explicitement une création ou un import sans statut antérieur.

La normalisation, la recherche, la validation et le gaz estimé restent côté navigateur. Les champs métier, les autorisations et la validation d’écriture restent sous le contrôle du contrat.
