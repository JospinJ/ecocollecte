# Signature Android — clé de signe et bonnes pratiques

## Emplacements

- Clé : `apps/mobile/ecocollecte.keystore` (générée par `keytool`, voir
  `docs/construction-android.md` § 2).
- Identifiants : variables `ECOCOLLECTE_STORE_FILE`, `ECOCOLLECTE_STORE_PASSWORD`,
  `ECOCOLLECTE_KEY_ALIAS`, `ECOCOLLECTE_KEY_PASSWORD` dans
  `apps/mobile/android/gradle.properties` — fichier **non versionné** (le dossier
  `android/` est régénéré par `expo prebuild` et ignoré).

## Règles absolues

1. **Ne jamais committer** le keystore ni les mots de passe — `.gitignore` les
   exclut (`*.keystore`, `*.jks`, `android/`).
2. Conserver une **copie de la clé hors du dépôt** (coffre-fort de l'équipe) : la
   même clé doit signer toutes les mises à jour d'une même application, sinon
   Android refuse l'installation par-dessus la version existante.
3. Validité recommandée : 10 000 jours (≈ 27 ans), RSA 2048 — commande du § 2.
4. Les deux variantes (`cm.ecocollecte.menage` et `cm.ecocollecte.collecteur`)
   peuvent partager la clé : ce sont des paquets Android distincts.
5. Une clé distincte doit être générée pour la production réelle si la clé de
   démonstration a circulé.

## Rotation / compromission

En cas de compromission avérée : nouvelle clé + `versionCode` incrémenté + re-téléversement
des deux applications (perte de la mise à jour silencieuse, pas des données) ;
l'inscription OTP par téléphone limite l'impact usager.
