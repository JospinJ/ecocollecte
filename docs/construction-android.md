# Construction locale des APK Android — voie principale (aucun compte requis)

Le projet ne dispose d'aucun compte Expo : la construction des deux APK
(`ecocollecte-menage.apk` et `ecocollecte-collecteur.apk`) se fait **localement par
Gradle**. Suivre ce document étape par étape sur la machine de construction.

## 1. Prérequis (une seule fois)

1. **JDK 17** — `sudo apt install openjdk-17-jdk` (ou équivalent), puis
   `export JAVA_HOME=$(dirname $(dirname $(readlink -f $(which java))))`.
2. **Android SDK** : installer les « command line tools » depuis
   developer.android.com, puis :
   ```bash
   export ANDROID_HOME=$HOME/Android/Sdk
   $ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager "platform-tools" "platforms;android-34" "build-tools;34.0.0"
   $ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager --licenses   # accepter
   ```
3. **Node 20+, pnpm** : `corepack enable && corepack prepare pnpm@9.15.0 --activate`.
4. **Installation du monorepo** :
   ```bash
   cd ecocollecte && pnpm install && pnpm --filter @ecocollecte/api prisma:generer
   ```

## 2. Clé de signature (une seule fois — à conserver HORS du dépôt)

```bash
cd apps/mobile
keytool -genkeypair -v -keystore ecocollecte.keystore -alias ecocollecte \
        -keyalg RSA -keysize 2048 -validity 10000
```

Renseigner ensuite dans `apps/mobile/android/gradle.properties` :
`ECOCOLLECTE_STORE_FILE`, `ECOCOLLECTE_STORE_PASSWORD`, `ECOCOLLECTE_KEY_ALIAS`,
`ECOCOLLECTE_KEY_PASSWORD` (voir `docs/signature-android.md`). Le `.keystore` est
dans `.gitignore` — **ne jamais le committer**.

## 3. Construction de chaque variante

```bash
cd apps/mobile

# variante MÉNAGE
APP_VARIANT=menage npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease
cd ..
# résultat : android/app/build/outputs/apk/release/app-release.apk
# à renommer et déposer : dist/ecocollecte-menage.apk

# variante COLLECTEUR
APP_VARIANT=collecteur npx expo prebuild --platform android --clean
cd android && ./gradlew assembleRelease
cd ..
# résultat à déposer : dist/ecocollecte-collecteur.apk
```

`expo prebuild` régénère `android/` (dossier ignoré) à partir d'`app.config.ts`,
y compris les permissions différenciées (`ACCESS_BACKGROUND_LOCATION` et
`FOREGROUND_SERVICE` uniquement pour la variante collecteur).

## 4. Empreintes

Après chaque construction, consigner dans le `README.md` la commande exacte et
l'empreinte :
```bash
sha256sum dist/ecocollecte-menage.apk dist/ecocollecte-collecteur.apk
```

## 5. Critères d'acceptation (section 16.4)

1. Installation sur Android 8.0 (API 26) et au-dessus (appareil ou émulateur).
2. Démarrage < 3 s sur un appareil d'entrée de gamme.
3. Taille < 60 Mo par application.
4. Parcours complet **en mode avion** pour l'application collecteur ; les opérations
   partent à la reconnexion (bandeau de synchronisation).
5. Permissions demandées au moment où elles servent, avec explication en français
   (composant `DemandePermission`).
6. `API_URL` et `EXPO_PUBLIC_GEOAPIFY_KEY` fournis par l'environnement — aucune
   valeur codée en dur.
7. Paiement de bout en bout avec la passerelle simulée, y compris l'échec
   (panneau de simulation de la console admin).
8. Commande et empreinte SHA-256 consignées dans le `README.md`.

## 6. Voie secondaire — EAS Build (pour plus tard)

`eas.json` est déjà écrit (profils `preview-menage` et `preview-collecteur`
produisant des **APK**, distribution interne). Le jour où un compte Expo existera :

```bash
pnpm add -g eas-cli && cd apps/mobile && eas login && eas build:configure
eas build -p android --profile preview-menage
eas build -p android --profile preview-collecteur
```

Aucune ligne de code ne change.
