import type { ConfigContext as AppConfigContext, ExpoConfig } from 'expo/config';

/* ---------------------------------------------------------------------------
 * Configuration Expo — deux variantes issues de la même base de code.
 * APP_VARIANT=menage    -> « EcoCollecte » (ménage)
 * APP_VARIANT=collecteur -> « EcoCollecte Collecteur » (terrain, hors ligne)
 * APP_VARIANT=unique     -> « EcoCollecte » (les deux profils, choix au démarrage)
 *
 * Choix des permissions : la localisation en arrière-plan et le service
 * au premier plan ne sont demandés que par la variante collecteur — et
 * uniquement pendant une tournée active (voir README.md, justification).
 * ------------------------------------------------------------------------- */

export default ({ config }: AppConfigContext): ExpoConfig => {
  const variante = process.env.APP_VARIANT ?? 'menage';
  const menage = variante === 'menage';
  const unique = variante === 'unique';
  return {
    ...config,
    name: menage || unique ? 'EcoCollecte' : 'EcoCollecte Collecteur',
    slug: unique ? 'ecocollecte' : menage ? 'ecocollecte-menage' : 'ecocollecte-collecteur',
    version: '1.0.0',
    icon: './assets/icone.png',
    splash: {
      image: './assets/splash.png',
      resizeMode: 'contain',
      backgroundColor: '#1F4E79',
    },
    android: {
      package: unique ? 'cm.ecocollecte' : menage ? 'cm.ecocollecte.menage' : 'cm.ecocollecte.collecteur',
      versionCode: 1,
      permissions: [
        'ACCESS_FINE_LOCATION',
        'ACCESS_COARSE_LOCATION',
        ...(menage ? [] : ['ACCESS_BACKGROUND_LOCATION', 'FOREGROUND_SERVICE']),
        'CAMERA',
        'POST_NOTIFICATIONS',
        'INTERNET',
      ],
      adaptiveIcon: { foregroundImage: './assets/icone.png', backgroundColor: '#1F4E79' },
    },
    plugins: [
      'expo-router',
      'expo-location',
      'expo-camera',
      'expo-notifications',
      'expo-sqlite',
      './plugins/android-release',
    ],
    extra: { apiUrl: process.env.API_URL, variante },
  };
};
