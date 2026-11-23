# Compte rendu — Lot 1 : Service de base (le cœur)

## Livré

- **Identité (UC-01 à UC-03)** : inscription + OTP simulé (journaux + réponse en
  MODE_DEMO + console admin), connexion des 4 rôles (jetons HMAC courts +
  rafraîchissement), domiciles avec quartier ouvert exigé, profil et préférences.
- **Demande (UC-04 à UC-08)** : création (quartier couvert sinon zone demandée
  enregistrée, plafond de 2 ponctuelles en attente, créneau ≥ 2 h sauf immédiat,
  impayés bloquants, montant figé sur la grille versionnée), diffusion **après
  encaissement** (écouteur PAIEMENT_CONFIRME), abonnements (formules, souscription,
  renouvellement, suspension ; décompte des collectes à la confirmation),
  calendrier du quartier + inscription de présence, confirmation par code à six
  chiffres, évaluation 1-5, confirmation automatique à 24 h.
- **Paiement (UC-09 à UC-11)** : `ServiceEncaissement` ouvert à l'extension
  (passerelles injectées, zéro branchement conditionnel), passerelle **simulée**
  conforme à la section 5.1 (webhook réel `/paiements/rappel`, panneau
  d'imposition des 4 scénarios, taux d'échec, délai configurable), squelettes MoMo
  et Orange documentés et non branchés, réconciliation idempotente (double débit
  détecté), relance des opérateurs muets, remboursement par **capacité**
  (`PasserelleRemboursable`), points immuables par `OperationPoints` (crédit à la
  confirmation, débit après annulation), récompenses, grille versionnée + journal.
- **Collecte (UC-12 à UC-15)** : disponibilité, missions du jour (tri créneau puis
  proximité), acceptation/refus, enregistrement avec preuves (horodatage **de
  saisie terrain**, écart > 100 m ⇒ « à vérifier » remonté à l'opérateur sans
  blocage), difficultés (motif, photo, position ; 3 inaccessibilités ⇒ proposition
  de point de remise), performances du jour.
- **Transverses** : notification (fenêtre 22 h-6 h sauf urgence, file différée,
  SMS simulé + poussée décrite), géolocalisation (géométrie plane + adaptateur
  Geoapify avec caches), audit (journal acteur/date/cible/avant-après),
  synchronisation (`POST /synchronisation` idempotent, ordre chronologique de
  saisie, conflit ⇒ arbitrage opérateur).
- **API** : filtre d'erreurs au format `{ code, message, details }`, garde JWT,
  WebSocket `collecteur:position` et `demande:statut`.
- **Application Ménage + application Collecteur** (Expo, deux variantes) : écrans
  complets, mode hors ligne SQLite + outbox avec clé d'idempotence, photos
  compressées (1280 px / 0,6), tuiles Geoapify mises en cache, bandeau de
  synchronisation.

## Testé

85 tests verts (noyau, contrats, identité 5, paiement 24 dont contrat des passerelles,
demande 16, collecte 8, exploitation 3, administration 4, synchronisation 5, logique
mobile 26 hors interface, client console 11) — tous sans base ni réseau (ports doublés).

## Démonstration

Panneau de simulation → rejouer « échec solde insuffisant » (paiement ECHOUE, événement
publié) et « délai d'attente » (rappel muet : la relance tranche). Parcours complet :
ménage demande → collecteur exécute hors ligne → synchronisation → paiement confirmé
par rappel → ménage confirme.

## Reste pour les lots suivants

Console opérateur/admin complète (lot 2-3), APK à construire sur machine avec SDK
(ADR 0006), téléversement des photos vers MinIO à brancher en production.
