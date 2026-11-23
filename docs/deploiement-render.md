# Déploiement sur Render

Le fichier `render.yaml` (racine du dépôt) décrit trois ressources :

| Ressource | Rôle |
|---|---|
| `ecocollecte-base` | PostgreSQL 16 + PostGIS (offre gratuite, **expire au bout de 30 jours**) |
| `ecocollecte-api` | API NestJS — `https://ecocollecte-api.onrender.com/api/v1` |
| `ecocollecte-console` | Console web opérateur / administrateur |

## Mise en ligne

1. Sur [dashboard.render.com](https://dashboard.render.com) : **New → Blueprint**, choisir ce dépôt GitHub.
2. Render lit `render.yaml` et demande les valeurs marquées `sync: false` :
   `GEOAPIFY_API_KEY` et `NEXT_PUBLIC_GEOAPIFY_KEY` (la même clé Geoapify).
3. **Apply**. Premier déploiement : 5 à 10 minutes.
4. Au démarrage, l'API applique les migrations puis, **si la base est vide**, charge
   les données de démonstration (comptes `+2376…`, mot de passe `Demo1234!`).
   Les redémarrages suivants n'effacent jamais rien.
5. Vérifier : `https://ecocollecte-api.onrender.com/api/v1/formules` doit répondre
   (une erreur `JETON_ABSENT` en JSON prouve que l'API tourne).

Si Render attribue un autre nom à l'API (nom déjà pris), corriger
`NEXT_PUBLIC_API_URL` dans les variables de `ecocollecte-console`, puis redéployer la console.

## Application mobile

Sur l'écran de connexion : **« Changer l'adresse du serveur »** →
`https://ecocollecte-api.onrender.com/api/v1`. Pour que ce soit l'adresse par défaut,
la mettre dans `apps/mobile/.env` (`API_URL` et `EXPO_PUBLIC_API_URL`) puis reconstruire
l'APK (`docs/construction-android.md`).

## Limites de l'offre gratuite

- L'API **s'endort après 15 minutes** sans requête : la première requête suivante prend
  30 à 60 secondes. Ouvrir l'adresse de l'API juste avant une démonstration.
- La base gratuite expire après 30 jours (1 Go).
- Le paiement reste simulé (`PASSERELLE_PAIEMENT=simulee`) : panneau de simulation dans la console.
