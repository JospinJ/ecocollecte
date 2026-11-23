# Application mobile EcoCollecte (Expo SDK 52)

Application React Native + Expo Router en TypeScript strict, **deux variantes issues de la
même base de code** :

| Variante `APP_VARIANT` | Application | Contenu |
|---|---|---|
| `menage` | EcoCollecte | Inscription + OTP, domiciles (GPS), demande de collecte, suivi, confirmation par code, évaluation, abonnement, calendrier du quartier, points et récompenses, historique, profil. |
| `collecteur` | EcoCollecte Collecteur | Connexion, disponibilité, missions du jour (créneau puis proximité), détail de mission + itinéraire, enregistrement de collecte (photo compressée), signalement de difficulté, performances — **mode hors ligne complet**. |

Le typage réseau vient du paquet partagé `@ecocollecte/contrats` (schémas Zod + DTO) ; les
objets-valeur (Position, Creneau, Montant, Telephone) viennent de `@ecocollecte/noyau`.

## Démarrage

```bash
# depuis la racine du monorepo (pnpm install déjà effectué)
pnpm --filter @ecocollecte/mobile dev               # variante MENAGE
pnpm --filter @ecocollecte/mobile dev:collecteur     # variante COLLECTEUR

# équivalent direct :
cd apps/mobile
APP_VARIANT=menage npx expo start
APP_VARIANT=collecteur npx expo start
```

Tests et qualité (tests PURS, sans appareil ni Expo) :

```bash
pnpm --filter @ecocollecte/mobile test     # Jest : outbox, synchronisation, tri des missions
pnpm --filter @ecocollecte/mobile lint     # ESLint
```

## Variables d'environnement

Copier `.env.example` puis renseigner (aucune valeur n'est codée en dur dans le dépôt) :

| Variable | Rôle |
|---|---|
| `API_URL` | Base complète de l'API (ex. `http://192.168.1.20:3000/api/v1`). Injectée dans `extra.apiUrl` à la construction ; repli d'exécution par `EXPO_PUBLIC_API_URL`. |
| `EXPO_PUBLIC_API_URL` | Repli d'exécution lu par le client API (`src/donnees/client-api.ts`). |
| `EXPO_PUBLIC_GEOAPIFY_KEY` | Clé publique Geoapify pour les tuiles raster, le géocodage inverse et les packs de tuiles hors ligne. **Jamais codée en dur.** |
| `APP_VARIANT` | `menage` (défaut) ou `collecteur` — choisit nom, slug, package Android, permissions et écrans. |

Sur un appareil physique, remplacer `localhost` par l'adresse IP locale du serveur d'API.

## Mode hors ligne (exigence majeure, section 11 du cahier des charges)

- Toute opération du terrain (disponibilité, collecte, difficulté) est écrite **en base locale
  SQLite ET dans la table `outbox`** avant l'affichage optimiste (identifiant, clé
  d'idempotence, horodatage de SAISIE) ;
- la demande de collecte créée sans réseau par le ménage suit la même voie (type `DEMANDE`,
  envoyée à la reconnexion vers `POST /demandes` avec sa propre clé d'idempotence) ;
- le `ServiceSynchronisation` rejoue la file dans l'ordre chronologique vers
  `POST /synchronisation` : un résultat `DEJA_TRAITE` est un succès ; `EN_ARBITRAGE` marque
  l'opération localement et la signale au collecteur ; **aucune opération n'est supprimée tant
  qu'elle n'est pas `ACCEPTÉE` ou `DEJA_TRAITE`** ;
- les photos de preuve sont compressées (largeur max 1280 px, qualité 0,6) avant mise en file ;
- les missions reçues en ligne sont miroirées en base : la liste du jour reste consultable
  sans réseau, les performances tombent sur le comptage local ;
- les tuiles Geoapify du quartier sont mises en cache au premier passage (pack hors ligne de
  MapLibre) et les géocodages inverses sont mémorisés en base locale ; le routage n'est appelé
  **qu'au démarrage d'une mission** (`GET /missions/:id/itineraire`).

## Permissions Android et leur justification

Demandées **au moment où elles servent**, avec un message d'explication en français
(`src/composants/DemandePermission.tsx`) :

| Permission | Variante | Moment et justification |
|---|---|---|
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | ménage + collecteur | Saisie du domicile, tri des missions par proximité, preuve de collecte. |
| `ACCESS_BACKGROUND_LOCATION` | collecteur uniquement | Uniquement au démarrage d'une tournée active, pour suivre la progression vers le ménage ; jamais en dehors d'une mission. |
| `FOREGROUND_SERVICE` | collecteur uniquement | Maintien de la position pendant une tournée active. |
| `CAMERA` | collecteur (et preuve) | Photo des sacs collectés — preuve de la prestation, compressée avant envoi. |
| `POST_NOTIFICATIONS` | ménage + collecteur | Arrivée du collecteur, rappels de passages planifiés ; demandée au choix de la préférence de notification. |
| `INTERNET` | ménage + collecteur | Appels à l'API EcoCollecte. |

## Construction de l'APK Android

La construction locale par Gradle (voie principale, aucun compte Expo requis) est documentée
étape par étape dans **`docs/construction-android.md` à la racine du dépôt** (JDK 17,
Android SDK, `ANDROID_HOME`, `expo prebuild`, signature `keytool`, `./gradlew
assembleRelease`, puis SHA-256 et dépôt des APK dans `dist/`).

Résumé :

```bash
cd apps/mobile
APP_VARIANT=menage     npx expo prebuild --platform android --clean
APP_VARIANT=collecteur npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease
```

Les profils EAS (voie secondaire, APK et non AAB) sont déjà écrits dans `eas.json`
(`preview-menage`, `preview-collecteur`, `production`) pour le jour où un compte Expo
sera ouvert.

## Ressources graphiques

`app.config.ts` référence `./assets/icone.png` et `./assets/splash.png` (bleu `#1F4E79`,
vert `#2E7D32`) : à générer dans `apps/mobile/assets/` avant `expo prebuild` — ils ne sont
pas versionnés.

## Arborescence

```
apps/mobile/
├─ app/                      # Expo Router
│  ├─ _layout.tsx            # providers i18n + TanStack Query, gate de variante
│  ├─ index.tsx              # aiguillage selon extra.variante
│  ├─ (menage)/              # 12 écrans du ménage (voir cahier des charges, section 11)
│  └─ (collecteur)/          # 8 écrans du collecteur (bandeau de synchronisation partout)
├─ src/
│  ├─ composants/            # Carte (MapLibre/Geoapify), Bouton, Champ, BandeauSync, DemandePermission
│  ├─ domaine/                # cas d'utilisation locaux (hors ligne), tri des missions, erreurs
│  ├─ donnees/                # ClientApi (jetons + idempotence), SQLite/Drizzle, outbox,
│  │                         # ServiceSynchronisation, cartographie, photos, conteneur
│  ├─ etat/                   # magasins Zustand (session, disponibilité, synchronisation)
│  ├─ hooks/                  # useReseau (reconnexion -> rejeu), useConteneur, resolverZod
│  └─ i18n/                   # français par défaut, anglais en repli
├─ app.config.ts              # section 16.1 du cahier des charges (variantes, permissions)
├─ eas.json                   # section 16.3 (profils APK)
├─ jest.config.cjs            # tests PURS (node) : outbox + synchronisation + tri
└─ babel.config.js            # preset expo
```
