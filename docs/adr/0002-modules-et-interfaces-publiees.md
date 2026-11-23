# ADR 0002 — Découpage des modules et dépendances par interfaces publiées

**Statut** : acceptée.

**Contexte** : le dossier de conception impose six modules métier alignés sur les
domaines fonctionnels, sans dépendance circulaire.

**Décision** : `identite`, `demande`, `paiement`, `collecte`, `exploitation`,
`administration` + transverses `notification`, `geolocalisation`, `synchronisation`,
`audit` + `noyau`. Un module n'accède jamais aux entités internes d'un autre :
il passe par l'interface publiée (ex. le module Exploitation affecte une demande
par `LECTURE_DEMANDES`/`ECRITURE_DEMANDES` ; le module Collecte manipule la vue
`VueDemandeTerrain`). Les besoins croisés passent par des événements de domaine :
`COLLECTE_CONFIRMEE` crédite les points sans que « collecte » connaisse « paiement ».

**Conséquences** : un besoin exprimé se traduit par une modification localisée ;
les tables sont partagées mais les vues sont étroites (ségrégation des interfaces).
