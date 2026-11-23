# ADR 0003 — Passerelle de paiement simulée, squelettes MoMo/Orange

**Statut** : acceptée (section 5.1 du cahier des charges).

**Contexte** : aucun contrat n'est signé avec un opérateur de paiement ; le parcours
doit pourtant être démontrable et la robustesse du domaine prouvée.

**Décision** : la passerelle simulée est la seule active. Elle n'est pas un bouchon
paresseux : `initier()` passe EN_COURS puis CONFIRME après un délai configurable ;
le panneau de simulation (console admin) impose succès / solde insuffisant / délai
d'attente / double débit à la prochaine transaction ; `SIMULATION_TAUX_ECHEC` éprouve
les échecs aléatoires ; elle émet un **webhook réel** vers `/api/v1/paiements/rappel`,
donc le code de réconciliation est réellement exercé ; elle respecte le même jeu de
**tests de contrat** qu'une passerelle réelle. `PasserelleMomo` et
`PasserelleOrangeMoney` sont des squelettes documentés (formats de requêtes en
commentaire), non branchés, exclus des tests d'intégration.

**Passage en production** : écrire la classe correspondante puis régler
`PASSERELLE_PAIEMENT=momo|orange` — **aucune autre ligne ne change** (test grandeur
nature du principe ouvert/fermé, vérifié par l'assemblage unique du module Paiement).
