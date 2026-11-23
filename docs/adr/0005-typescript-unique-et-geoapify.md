# ADR 0005 — TypeScript unique, cartographie Geoapify, quotas

**Statut** : acceptée.

**Contexte** : équipe réduite ; un seul langage du mobile au serveur ; plan gratuit
Geoapify limité (≈ 3 000 crédits/jour, 5 requêtes/s).

**Décision** : TypeScript partout (React Native + Expo, NestJS, Next.js) ; types et
schémas de validation Zod partagés dans `packages/contrats` (le même schéma valide
la saisie mobile et la requête serveur). Toute la cartographie passe par le port
`ServiceCartographie` ; l'adaptateur Geoapify met en cache les géocodages inverses
et les itinéraires ; le routage n'est appelé **qu'au démarrage d'une mission** ;
le mobile met en cache les tuiles du quartier ; les clés sont lues dans
`GEOAPIFY_API_KEY`, `EXPO_PUBLIC_GEOAPIFY_KEY`, `NEXT_PUBLIC_GEOAPIFY_KEY`.

**Conséquences** : changer de fournisseur ne touche qu'un adaptateur ; le quota
gratuit tient ; aucune clé n'est versionnée.
