# Automatisation de la démonstration

Le [guide d’enregistrement](../docs/demo/RECORDING_GUIDE.md) décrit les commandes PowerShell à exécuter à la racine. Le [scénario](../docs/demo/DEMONSTRATION.md) présente l’ordre des opérations.

| Fichier | Responsabilité |
| --- | --- |
| `setup.mjs` | Acquisition et contrôle des outils de capture |
| `environment.mjs` | Tests, services isolés, lancement et disponibilité |
| `wallet.mjs` | Profil Chromium, Synpress, demandes de connexion et de signature |
| `scenarios/main.mjs` | Parcours navigateur et captures d’écran |
| `scenarios/registry.mjs` | Vérification RPC des reçus, historiques et rejets |
| `presentation.mjs` | Capture du navigateur, fenêtres MetaMask, sous-titres et export |
| `run.mjs` | Exécution et nettoyage des modes de démonstration |

