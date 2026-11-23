# ADR 0007 — Géométrie des quartiers : polygones Json + géométrie plane côté domaine

**Statut** : acceptée.

**Contexte** : Prisma n'expose pas nativement les colonnes PostGIS ; les calculs
d'appartenance doivent rester testables sans base.

**Décision** : les limites de quartier sont stockées en Json GeoJSON (`Polygon`) ;
l'appartenance d'une position à un quartier est calculée par la géométrie plane du
domaine (lancer de rayon, distance haversine) — testée unitairement, identique côté
mobile. La migration active l'extension PostGIS et crée les index : les requêtes
spatiales brutes de l'exploitation (supervision, indicateurs) peuvent y recourir.

**Conséquences** : aucune dépendance de build à PostGIS pour les tests ; le passage
à des requêtes spatiales natives reste possible sans toucher au domaine.
