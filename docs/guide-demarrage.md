# Guide de démarrage — EcoCollecte

## 1. Prérequis

- Node 20+ et pnpm 9 (`corepack enable`)
- Docker (PostgreSQL 16 + PostGIS, Redis, MinIO) — en alternative : PostgreSQL
  avec PostGIS, Redis et MinIO installés à la main aux mêmes ports.

## 2. Variables d'environnement

Copier `apps/api/.env.example` vers `apps/api/.env`, puis renseigner au minimum :

```
DATABASE_URL="postgresql://ecocollecte:ecocollecte@localhost:5432/ecocollecte?schema=public"
JWT_SECRET="<48 caractères minimum>"
MODE_DEMO="true"
PASSERELLE_PAIEMENT="simulee"
```

Clés Geoapify : `GEOAPIFY_API_KEY` (API), `EXPO_PUBLIC_GEOAPIFY_KEY` (mobile),
`NEXT_PUBLIC_GEOAPIFY_KEY` (console). Créer un compte gratuit geoapify.dev pour
obtenir une clé — **aucune clé n'est versionnée**.

## 3. Séquence complète

```bash
docker compose -f infra/docker-compose.yml up -d
pnpm install
pnpm --filter @ecocollecte/api prisma:generer
pnpm --filter @ecocollecte/api migrations        # prisma migrate deploy
pnpm seed                                       # données de démonstration
pnpm dev
```

## 4. Ce qui démarre

| Service | Adresse | Rôle |
| --- | --- | --- |
| API | http://localhost:3000/api/v1 | 24 cas d'utilisation |
| Console | http://localhost:3001 | opérateur + administrateur |
| Mobile ménage | `pnpm dev:mobile` | application EcoCollecte |
| Mobile collecteur | `APP_VARIANT=collecteur npx expo start` (dans apps/mobile) | application collecteur |

## 5. Parcours de démonstration (critère du lot 1)

1. **Ménage** (`+237690000101` / `Demo1234!`) : accueil → « Appeler un collecteur »
   → quantité, créneau, moyen de paiement MoMo → la demande part.
2. **Console admin** (`+237600000001`) : page Intégrations — le panneau de
   simulation impose « succès » (ou rejouer « échec solde insuffisant », « délai
   d'attente », « double débit »).
3. Le paiement simulé confirme par **webhook réel** : la demande est diffusée aux
   collecteurs du quartier.
4. **Collecteur** (`+237670000010`) : passer en mode avion — l'application reste
   pleinement utilisable : accepter la mission, enregistrer la collecte (quantité,
   photo, position) — bandeau « 1 opération en attente ».
5. Rétablir le réseau : l'outbox part en `POST /synchronisation`, horodatée de la
   saisie terrain ; le code de confirmation à six chiffres s'affiche.
6. **Ménage** : confirmer avec le code → note 1-5 → les 10 points arrivent
   (`GET /points/historique`).

## 6. Sauvegardes (UC-24)

Le service de sauvegarde enregistre les lancements ; l'export physique documenté :

```bash
docker exec ecocollecte-base pg_dump -U ecocollecte ecocollecte | gzip > sauvegarde.sql.gz
```

Planifier par cron (quotidien) et conserver une rétention de 14 jours hors de la
machine applicative.
