# EcoCollecte

Application de collecte des déchets ménagers **à la demande et sur abonnement** pour
l'arrondissement de **Yaoundé VI (Cameroun)** : le ménage appelle le service quand il
a des déchets, un collecteur du quartier accepte la mission, la prestation est tracée
(position, horodatage, photo, code de confirmation), payée en mobile money et
récompensée en points. L'opérateur programme en parallèle des collectes fixes par
quartier et propose des abonnements.

- **Flexibilité** : le ménage choisit le moment, il est prévenu de l'arrivée.
- **Traçabilité** : chaque collecte porte sa preuve.
- **Soutenabilité** : paiement rattaché à la prestation, abonnements récurrents, récompenses.

## Démarrage en une commande

```bash
docker compose -f infra/docker-compose.yml up -d   # PostgreSQL 16 + PostGIS, Redis, MinIO
pnpm install
pnpm --filter @ecocollecte/api prisma:generer
pnpm --filter @ecocollecte/api migrations          # prisma migrate deploy
pnpm seed                                          # données de démonstration
pnpm dev
```

- API : http://localhost:3000/api/v1
- Console : http://localhost:3001
- Mobile : `pnpm dev:mobile` (variante ménage) et `pnpm dev:mobile:collecteur`
  (lire `apps/mobile/README.md` ; construction des APK : `docs/construction-android.md`).

## Comptes de démonstration (mot de passe commun : `Demo1234!`)

| Rôle | Téléphone | Remarques |
| --- | --- | --- |
| Administrateur | +237600000001 | console admin : comptes, quartiers, paramètres, panneau de simulation, journaux |
| Opérateur | +237600000002 | console opérateur : supervision, planning, tarifs, indicateurs |
| Collecteurs | +237670000010 à +237670000013 | application collecteur, mode hors ligne |
| Ménages | +237690000101 à +237690000125 | application ménage |

Le seed installe les quartiers pilotes **Biyem-Assi, Mendong, Etoug-Ebé** (ouverts),
**Melen** et **Obili** (préparés, fermés — pour démontrer l'ouverture d'un quartier),
une grille tarifaire versionnée, deux semaines d'historique, des passages planifiés
publiés et des points de récompense. Les limites de quartier sont des polygones
**approximatifs à ajuster sur le terrain** (commentaires dans `apps/api/prisma/seed.ts`).

## Structure du dépôt

```
ecocollecte/
├─ apps/
│  ├─ api/        # NestJS — modules identite, demande, paiement, collecte, exploitation, administration
│  ├─ mobile/     # Expo (deux variantes : EcoCollecte et EcoCollecte Collecteur)
│  └─ console/    # Next.js — console opérateur + administrateur
├─ packages/
│  ├─ noyau/      # objets-valeur, erreurs métier, horloge, bus d'événements
│  ├─ contrats/   # schémas Zod et types partagés API/mobile/console
│  └─ config/     # ESLint, Prettier, TypeScript partagés
├─ infra/         # docker-compose (postgres+postgis, redis, minio)
├─ docs/          # ADR, guide de démarrage, construction et signature Android
└─ .github/       # intégration continue
```

## Architecture

Couches + cœur hexagonal (ports et adaptateurs) : **les flèches vont toujours vers
le domaine**. Le domaine ne dépend d'aucun cadriciel, d'aucune base, d'aucun service
externe ; il déclare des interfaces (ports), l'infrastructure fournit les adaptateurs,
l'assemblage se fait dans les modules NestJS. Six modules métier, quatre transverses
(notification, géolocalisation, synchronisation, audit), un noyau. Aucune dépendance
circulaire : les besoins croisés passent par des événements de domaine (ex.
`COLLECTE_CONFIRMEE` crédite les points sans que « collecte » connaisse « paiement »).

Les cinq principes SOLID sont appliqués et testés : cas d'utilisation à responsabilité
unique, passerelles de paiement injectées dans une liste (aucun `switch` sur un
fournisseur — le basculement `PASSERELLE_PAIEMENT=simulee|momo|orange` ne change
aucune autre ligne), capacités optionnelles isolées (`PasserelleRemboursable`) avec
jeu de tests de contrat partagé, interfaces étroites (`LectureDemandes`,
`EcritureDemandes`), dépendances inversées par jetons d'injection.

## Services simulés (section 5.1 du cahier des charges)

Aucun contrat opérateur n'étant signé : la **passerelle de paiement simulée** est la
seule active (webhook réel vers `/paiements/rappel`, panneau d'imposition de
succès / solde insuffisant / délai d'attente / double débit, taux d'échec aléatoire) ;
`PasserelleMomo` et `PasserelleOrangeMoney` sont des **squelettes documentés**
(signatures et formats des requêtes en commentaire de classe), non branchés. L'OTP
est écrit dans les journaux, renvoyé en réponse quand `MODE_DEMO=true` et visible
dans la console d'administration. La construction d'APK passe par Gradle en local
(aucun compte Expo) ; `eas.json` est prêt pour le jour où un compte existera.

## Cartographie — Geoapify

Toute la cartographie passe par le port `ServiceCartographie` (adaptateur Geoapify) :
tuiles, géocodage inverse (mis en cache), routage (profils `drive` et `walk`,
appelé **uniquement au démarrage d'une mission**), cartes statiques. Les clés sont
lues dans `GEOAPIFY_API_KEY` (serveur) et `EXPO_PUBLIC_GEOAPIFY_KEY` /
`NEXT_PUBLIC_GEOAPIFY_KEY` (clients) — **jamais codées en dur**.

## Tests

```bash
pnpm test        # noyau, contrats, domaine/application de l'API, logique mobile, client console
```

85 tests couvrent notamment : les seize règles de gestion (quartier non desservi,
plafond de demandes simultanées, créneau minimum, diffusion après encaissement,
décompte d'abonnement, écart de 100 m « à vérifier », irréversibilité à 48 h,
confirmation automatique à 24 h, points crédités à la confirmation, débit après
annulation, grille versionnée, idempotence, horodatage terrain, fenêtre de
notifications, point de remise après trois inaccessibilités, journalisation),
le contrat des passerelles (y compris la simulée), la réconciliation des webhooks
(double débit ignoré), la synchronisation hors ligne (rejeu sans doublon, conflit
transmis à l'opérateur), l'ouverture/fermeture de quartier et le panneau de simulation.

## Périmètre

**Hors périmètre** (exigence du cahier des charges) : évacuation des points de
regroupement par camions-bennes, tri et valorisation, déchets non ménagers,
résorption des dépotoirs, comptabilité générale, gestion du parc de tricycles.

## Documentation

- `docs/adr/` — décisions d'architecture (0001 à 0007)
- `docs/guide-demarrage.md` — mise en route détaillée
- `docs/construction-android.md` — construction locale des deux APK (Gradle)
- `docs/signature-android.md` — clé de signature et bonnes pratiques
- `docs/comptes-rendus/` — comptes rendus de lots
