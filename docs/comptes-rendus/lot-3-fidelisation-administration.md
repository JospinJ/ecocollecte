# Compte rendu — Lot 3 : Fidélisation et administration

## Livré

- **UC-10 / UC-11** : points et récompenses — crédit à la confirmation (jamais
  avant), débit après annulation fondée, historique, catalogue, utilisation contre
  points avec décrément de stock et solde contrôlé.
- **UC-20** : indicateurs par quartier (demandes, collectes, taux d'honorisation,
  abonnés actifs, recettes, volumes) avec export CSV côté console.
- **UC-21** : comptes et habilitations — création de compte par rôle
  (journalisée), activation/suspension (journalisée avant/après).
- **UC-22** : quartiers et paramétrage — création avec **tracé des limites sur
  carte** (clics = sommets, fermeture du polygone), ouverture/fermeture du service
  (de bout en bout : Melen et Obili sont semés fermés pour la démonstration),
  paramètres généraux (rayon de vérification, délais, barème de points, fenêtre
  de notifications, paiement après service).
- **UC-23** : intégrations — état des intégrations, **panneau de simulation**
  (succès / solde insuffisant / délai d'attente / double débit + taux d'échec),
  codes OTP récents (mode démo), notifications émises.
- **UC-24** : journaux d'audit (filtre par action), sauvegardes (liste +
  lancement ; procédure pg_dump documentée dans le guide de démarrage).
- **Console administrateur** : comptes, quartiers (tracé), paramètres,
  intégrations (panneau de simulation), journaux, sauvegardes.

## Testé

Journalisation de toutes les opérations sensibles (règle 16) ; ouverture de quartier
de bout en bout ; panneau de simulation piloté sans consommer le scénario ; les
points passent uniquement par des opérations immuables.

## Commandes

Console admin : `+237600000001` / `Demo1234!` — page Intégrations pour le panneau.
