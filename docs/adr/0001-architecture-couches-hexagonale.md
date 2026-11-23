# ADR 0001 — Architecture en couches avec cœur hexagonal

**Statut** : acceptée (reprise du dossier de conception, chapitre 2).

**Contexte** : le terrain est mal couvert par le réseau (mode hors ligne obligatoire),
les opérateurs de paiement changeront, le service s'étendra quartier par quartier.

**Décision** : couches présentation / exposition / domaine / infrastructure, avec le
cœur métier organisé en ports et adaptateurs. La règle de dépendance est absolue :
les flèches vont toujours vers le domaine. Le domaine déclare `PasserellePaiement`,
`ServiceCartographie`, `LectureDemandes`, `EcritureDemandes`… ; l'infrastructure
fournit les adaptateurs (Prisma, Geoapify, passerelle simulée) ; l'assemblage se
fait uniquement dans les modules NestJS.

**Conséquences** : un changement de fournisseur = une nouvelle classe d'adaptateur ;
les cas d'utilisation se testent sans base ni réseau (85 tests au vert) ; un module
en échec n'entraîne jamais le reste.
