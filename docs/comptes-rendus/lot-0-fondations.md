# Compte rendu — Lot 0 : Fondations

## Livré

- Monorepo pnpm (`pnpm-workspace.yaml`), `tsconfig.base.json` partagé,
  `packages/config` (ESLint à plat, Prettier, TS).
- `packages/noyau` : objets-valeur immuables (`Montant` en FCFA, `Position` avec
  précision et distance haversine, `Creneau` vérifié, `Telephone` camerounais
  normalisé, `Reference`), 20 erreurs métier codées, horloge (système + figée),
  identifiants, bus d'événements de domaine, paramètres par défaut des 16 règles.
- `packages/contrats` : schémas Zod et types DTO de toute l'API (auth, ménages,
  demandes, abonnements, paiements, récompenses, missions, synchronisation,
  exploitation, administration) — la même validation tourne sur mobile, console
  et serveur.
- `infra/docker-compose.yml` : PostgreSQL 16 + PostGIS, Redis, MinIO.
- CI GitHub Actions (génération Prisma, tests, typage, lint).
- Schéma Prisma complet + migration initiale SQL + seed (quartiers pilotes,
  comptes, grille tarifaire, deux semaines d'historique).

## Testé

Noyau (8) et contrats (6) : 14 tests verts sans base ni réseau.

## Commandes

`docker compose -f infra/docker-compose.yml up -d` ; `pnpm install` ;
`pnpm --filter @ecocollecte/api prisma:generer` ; `pnpm seed` ; `pnpm test`.
