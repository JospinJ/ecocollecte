# ADR 0004 — Fonctionnement hors ligne du collecteur

**Statut** : acceptée (exigence majeure du cahier des charges).

**Contexte** : les quartiers sont mal couverts par le réseau ; l'application du
collecteur doit être pleinement utilisable sans réseau.

**Décision** : toute opération du terrain est d'abord écrite en base locale SQLite
**et** dans une table `outbox`, puis affichée comme prise en compte (optimiste) ;
chaque opération porte une **clé d'idempotence** générée sur l'appareil ; le service
de synchronisation rejoue l'outbox **dans l'ordre chronologique de saisie** (jamais
l'ordre d'arrivée réseau) vers `POST /synchronisation` — le serveur mémorise chaque
clé traitée et renvoie `DEJA_TRAITE` au rejeu, sans créer de doublon ; l'horodatage
retenu est celui de la **saisie sur le terrain** (une collecte saisie à 7 h et
transmise à midi reste datée de 7 h) ; les photos sont compressées (1280 px, 0,6)
avant mise en file ; les conflits (demande annulée entre-temps) ne sont **pas**
résolus silencieusement : l'opération passe en `EN_ARBITRAGE` et remonte à
l'opérateur (UC-14).

**Conséquences** : le collecteur voit un bandeau « N opérations en attente » ;
les tests de la transversale synchronisation couvrent rejeu, ordre et conflit.
