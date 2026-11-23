/* ---------------------------------------------------------------------------
 * Plugin Expo — réglages Android des APK de release, rejoués à chaque
 * `expo prebuild --clean` (le dossier android/ est régénéré, jamais édité) :
 *
 *  1. HTTP en clair autorisé : en démonstration, l'API est servie en http://
 *     sur le réseau local ; Android le bloque par défaut hors build debug.
 *  2. Signature release par la clé EcoCollecte (docs/signature-android.md) :
 *     ECOCOLLECTE_STORE_FILE, ECOCOLLECTE_STORE_PASSWORD, ECOCOLLECTE_KEY_ALIAS,
 *     ECOCOLLECTE_KEY_PASSWORD lus dans gradle.properties (ou ~/.gradle/).
 *     Sans ces propriétés, repli sur la clé de debug.
 *  3. Plugin Kotlin aligné sur kotlinVersion (1.9.25, attendu par le
 *     compilateur Compose d'expo-modules-core) : sans version explicite,
 *     Gradle retient la 1.9.24 de React Native et la compilation échoue.
 * ------------------------------------------------------------------------- */
const {
  withAndroidManifest,
  withAppBuildGradle,
  withProjectBuildGradle,
} = require('expo/config-plugins');

const CONFIG_RELEASE = `
        release {
            if (project.hasProperty('ECOCOLLECTE_STORE_FILE')) {
                storeFile file(ECOCOLLECTE_STORE_FILE)
                storePassword ECOCOLLECTE_STORE_PASSWORD
                keyAlias ECOCOLLECTE_KEY_ALIAS
                keyPassword ECOCOLLECTE_KEY_PASSWORD
            }
        }`;

function withHttpEnClair(config) {
  return withAndroidManifest(config, (modifie) => {
    const application = modifie.modResults.manifest.application?.[0];
    if (application) {
      application.$['android:usesCleartextTraffic'] = 'true';
    }
    return modifie;
  });
}

function withSignatureRelease(config) {
  return withAppBuildGradle(config, (modifie) => {
    let gradle = modifie.modResults.contents;
    if (!gradle.includes('ECOCOLLECTE_STORE_FILE')) {
      gradle = gradle.replace(/signingConfigs\s*\{/, (debut) => `${debut}${CONFIG_RELEASE}`);
      gradle = gradle.replace(
        /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
        "$1signingConfig project.hasProperty('ECOCOLLECTE_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
      );
    }
    modifie.modResults.contents = gradle;
    return modifie;
  });
}

function withVersionKotlin(config) {
  return withProjectBuildGradle(config, (modifie) => {
    modifie.modResults.contents = modifie.modResults.contents.replace(
      "classpath('org.jetbrains.kotlin:kotlin-gradle-plugin')",
      'classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:${kotlinVersion}")',
    );
    return modifie;
  });
}

module.exports = (config) => withVersionKotlin(withSignatureRelease(withHttpEnClair(config)));
