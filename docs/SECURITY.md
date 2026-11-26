# Sécurité de CivicLedger

## Périmètre

Le modèle couvre les portefeuilles ordinaires, les comptes privilégiés, les fichiers importés non fiables, un fournisseur RPC déconnecté et les erreurs de signature. Le nœud unique Hardhat est sous le contrôle de son opérateur. Le navigateur consulte le RPC local configuré et MetaMask signe pour le compte sélectionné.

| Risque | Contrôle |
| --- | --- |
| Écriture privilégiée depuis un wallet ordinaire | OpenZeppelin AccessControl et contrôles d’affectation dans le contrat. Le masquage des contrôles à l’écran reflète les permissions lues. |
| Équipe désactivée ou étrangère au dossier | Rôle `TEAM_ROLE` actif et égalité avec l’adresse affectée pour les interventions d’équipe. L’affectation initiale vérifie le rôle actif. |
| Saut, répétition ou retour d’état | Les transitions explicites prennent le statut courant du stockage. Les commentaires de résolution et de clôture sont obligatoires. |
| Doublon importé | Identifiant ASCII canonique, préfixe réservé, vérifications côté aperçu et index d’unicité dans le contrat. Un lot invalide est annulé intégralement. |
| Fichier mal formé ou charge excessive | Validation du format, 2 Mio, 400 lignes, première feuille, refus des formules dans les champs consommés, analyse dans un worker avec délai. Le contrat revérifie chaque entrée retenue. |
| Texte inutilisable dans les lectures | Longueurs bornées en octets, validité UTF-8 et champs obligatoires au niveau Solidity. Les valeurs sont rendues comme du texte React. |
| Changement de compte ou de réseau en cours d’écriture | Écoute des changements, permissions indexées par compte, nouvelle vérification du compte et du réseau avant la signature. Une reprise revérifie les identifiants. |
| Rejet, transaction remplacée, RPC déconnecté | États de transaction distincts. Le succès exige un reçu réussi. Une transaction à statut incertain peut être vérifiée par son hash ou dans le registre avant reprise. |
| Perte de l’administration | Toute révocation ou renonciation du dernier administrateur est refusée. Un autre administrateur peut remplacer le premier. |

## Données publiques et clés

Les informations passées au contrat, les acteurs et leurs commentaires font partie de l’état ou des journaux de la chaîne. L’interface demande des lieux publics et des identités fictives. Le contrat ne peut pas déterminer la nature personnelle d’un texte. L’import conserve le déclarant source comme un libellé. L’adresse qui signe représente le seul émetteur vérifié.

Utilisez les clés des comptes de développement Hardhat dans un profil MetaMask dédié. Elles apparaissent dans la console du nœud de développement et sont publiquement connues. Le code frontend, les manifestes et les données exportent uniquement des adresses publiques. Évitez de connecter un portefeuille réel ou d’exposer le RPC au réseau.

## Limites

- Hardhat est un nœud de développement en mémoire, qui propose des comptes déverrouillés et que son opérateur peut réinitialiser. Il ne fournit aucune garantie de décentralisation ou de pérennité.
- La vérification du manifeste détecte un réseau ou un déploiement obsolète. Les réponses reçues dépendent du RPC configuré.
- Le contrat ne prévoit pas de réaffectation après le passage à `Assigned`. La municipalité peut poursuivre l’intervention si un rôle d’équipe est révoqué.
- Un portefeuille privilégié compromis peut effectuer les opérations de ce rôle. Une administration externe, des signatures multiples, la modération et un audit formel dépassent le périmètre local.
- Les limites du fichier et le worker réduisent l’impact d’un classeur hostile. Le décodage d’un conteneur compressé reste soumis à la mémoire du navigateur.
- Un import multi-lots est atomique par transaction. Après une interruption, un identifiant désormais présent est exclu de la reprise. L’historique public permet d’attribuer la transaction qui l’a effectivement inscrit.
