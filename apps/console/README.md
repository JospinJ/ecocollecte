# Console web EcoCollecte (opérateur + administrateur)

Console web d'exploitation et d'administration du service de collecte EcoCollecte
(arrondissement de Yaoundé VI). Next.js 15 (App Router) + React 19 + TypeScript +
Tailwind CSS + Recharts + MapLibre GL ; tout le typage des échanges vient des
contrats partagés (`@ecocollecte/contrats`).

## Démarrage

Prérequis : Node 20+, pnpm 9+, l'API démarrée (voir `apps/api`) avec sa base
PostgreSQL initialisée et le jeu de données de démonstration chargé.

```bash
# à la racine du monorepo
pnpm install

# 1) démarrer l'API (port 3000) — voir apps/api/.env.example
pnpm dev:api

# 2) charger le jeu de données de démonstration (comptes, quartiers, grilles)
pnpm seed

# 3) démarrer la console (port 3001)
pnpm dev:console
```

La console est alors accessible sur http://localhost:3001. Sans `.env.local`, elle
suppose que l'API répond sur `http://localhost:3000/api/v1` (valeur de repli de
développement).

## Variables d'environnement

Copier `.env.example` en `.env.local` (aucune valeur n'est commitée) :

| Variable                   | Rôle                                                             |
| -------------------------- | ---------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL`      | URL de base de l'API (ex. `http://localhost:3000/api/v1`).        |
| `NEXT_PUBLIC_GEOAPIFY_KEY` | Clé Geoapify pour les tuiles raster de la carte MapLibre.         |

Sans clé Geoapify, la carte fonctionne en mode dégradé sur les tuiles publiques
OpenStreetMap (bandeau signalé à l'écran) : les marqueurs, polygones et tracés
restent opérationnels.

## Comptes de démonstration

Créés par le jeu de données de l'API (`pnpm seed`) ; la liste faisant foi est
celle du seed de `apps/api` (mot de passe commun aux comptes de démonstration :
`Demo1234`).

| Rôle           | Téléphone       | Accès                                            |
| -------------- | --------------- | ------------------------------------------------ |
| Administrateur | `+237600000001` | Espace administrateur + espace opérateur         |
| Opérateur      | `+237600000002` | Espace opérateur                                 |
| Collecteur     | `+237600000011` | Application mobile (la console refuse ce rôle)   |
| Ménage         | `+237600000021` | Application mobile (la console refuse ce rôle)   |

La page de connexion pré-remplit le formulaire d'un clic sur l'un de ces comptes.

## Espace opérateur

| Page               | Contenu                                                                     |
| ------------------ | --------------------------------------------------------------------------- |
| `/tableau-de-bord` | Chiffres du jour + graphiques Recharts (statuts, recettes 14 j, types).      |
| `/supervision`     | Carte MapLibre des demandes en cours + affectation manuelle (+ WebSocket temps réel facultatif). |
| `/demandes`        | File des demandes, filtre par statut, affectation manuelle.                 |
| `/collecteurs`     | Disponibilité, capacité, note ; suspension / réactivation.                  |
| `/passages`        | Création d'un passage (quartier, date, plage, collecteurs) et publication du planning. |
| `/tarifs`         | Nouvelle version de grille tarifaire par quartier et type de service.        |
| `/indicateurs`     | Indicateurs du quartier (30 jours) + graphiques + export CSV.                |

## Espace administrateur

| Page            | Contenu                                                                          |
| --------------- | -------------------------------------------------------------------------------- |
| `/comptes`      | Création de compte par rôle + activation / suspension.                           |
| `/quartiers`    | Liste + création avec TRACÉ DES LIMITES SUR LA CARTE (clics = sommets, fermeture du polygone) + ouverture / fermeture du service. |
| `/parametres`   | Seuils : rayon de vérification, délai de confirmation, barème de points, fenêtre de notifications. |
| `/integrations` | LE PANNEAU DE SIMULATION (section 5.1) — voir ci-dessous.                         |
| `/journaux`     | Journal d'audit, filtre par action, export CSV.                                   |
| `/sauvegardes`  | Historique des sauvegardes + lancement.                                           |

## Le panneau de simulation (page `/integrations`)

Critère d'acceptation du lot 1 :

- quatre boutons « forcer la prochaine transaction : succès / solde insuffisant /
  délai d'attente / double débit » (`POST /admin/integrations/simulation`) ;
- un champ « taux d'échec aléatoire » (0 à 100 %, transmis à l'API entre 0 et 1) ;
- l'état rafraîchi de `GET /admin/integrations/etat` : passerelle active,
  passerelles installées, scénario imposé, taux d'échec, codes OTP récents
  (mode démonstration) et notifications envoyées.

Le scénario imposé prépare la PROCHAINE transaction puis est consommé par la
passerelle ; l'état est en mémoire et remis à zéro au redémarrage de l'API.

## Tests

Logique pure uniquement (aucun réseau, aucun DOM) :

```bash
pnpm --filter @ecocollecte/console test
```

Couvre l'interpolation d'URL (`construireUrl`), l'extraction du champ `donnees`
et la traduction des corps d'erreur de l'API en erreurs typées de la console.

## Conventions

- Toutes les requêtes transitent avec l'en-tête `Authorization: Bearer <jeton>` ;
  le jeton court et son jeton de rafraîchissement sont conservés dans le
  `localStorage`, un 401 déclenche une unique tentative de rafraîchissement.
- Interfaces, messages d'erreur et états vides : en français.
- Charte : bleu `#1F4E79` dominant, vert `#2E7D32` pour les succès, ambre
  `#F59E0B` pour les attentes (section 16.1 du cahier des charges).
