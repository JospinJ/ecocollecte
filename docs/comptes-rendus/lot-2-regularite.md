# Compte rendu — Lot 2 : Régularité

## Livré

- **UC-05** : calendrier des passages publiés du quartier + inscription de
  présence (ménage et consultation).
- **UC-06** : abonnements — catalogue des formules, souscription avec initiation
  de paiement, renouvellement, suspension, suppression ; activation à la
  confirmation du paiement ; décompte des collectes restantes à chaque collecte
  confirmée d'un abonné.
- **UC-16** : gestion des collecteurs par l'opérateur (liste avec missions du jour,
  note, disponibilité ; suspension / réactivation).
- **UC-17** : passages planifiés — planification par quartier/date/plage/collecteurs,
  **publication** (arrêts préparés depuis les inscrits, événement PASSAGE_PUBLIE,
  rappels aux ménages inscrits via la transversale notification).
- **UC-18** : supervision — file des demandes avec filtre, affectation manuelle
  (interface publiée du module Demande), carte des points de supervision,
  WebSocket temps réel (console).
- **UC-19** : tarifs versionnés — nouvelle version de grille journalisée
  (l'active est archivée, jamais modifiée) + formules.
- **Console opérateur** : tableau de bord, supervision, demandes, collecteurs,
  passages, tarifs, indicateurs avec export CSV.

## Testé

Publication de planning déclenchant les rappels aux inscrits (test vert) ;
affectation manuelle ; indicateurs par quartier ; suspension/réactivation.

## Commandes

`pnpm dev` puis console http://localhost:3001 — connexion opérateur
`+237600000002` / `Demo1234!`.
