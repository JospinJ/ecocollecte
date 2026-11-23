# ADR 0006 — Écart à l'environnement : APK non construit dans la sandbox

**Statut** : acceptée — écart documenté à la section 5.1 du cahier des charges,
conformément à la règle « si tu dois dévier, dis-le, explique pourquoi, propose
l'alternative ».

**Contexte** : la section 16 impose deux APK produits par construction locale
Gradle (aucun compte Expo). L'environnement d'exécution de ce dépôt ne fournit
**pas d'Android SDK** (pas de dossier `ANDROID_HOME`, pas de build-tools), et
l'installation d'un SDK Android (~500 Mo + licences) n'y est pas disponible.

**Décision** : tout ce qui précède et suit la construction est livré :
`app.config.ts` conforme à la section 16.1 (variantes, permissions différenciées,
icônes générées), `eas.json` conforme à la section 16.3, `docs/construction-android.md`
reproductible étape par étape (JDK 17, plateforme 34, build-tools, `expo prebuild`,
keystore, `./gradlew assembleRelease` pour chaque variante) et
`docs/signature-android.md`. La construction elle-même s'exécute sur la machine de
l'équipe disposant de l'SDK — vérification finale des critères 16.4 à y reporter.

**Alternative proposée** : dès qu'un compte Expo existera, `eas build -p android
--profile preview-menage` (APK déjà configuré) sans toucher au code.
