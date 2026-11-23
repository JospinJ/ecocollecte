import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { fr } from './fr';
import { en } from './en';

/* ---------------------------------------------------------------------------
 * Internationalisation — français par défaut (Yaoundé VI, Cameroun),
 * anglais en repli. Initialisée au démarrage (import côté app/_layout.tsx).
 * ------------------------------------------------------------------------- */

export const LANGUE_PAR_DEFAUT = 'fr';

let initialise = false;

/** Initialise i18next une seule fois (idempotent, utile aux tests et au rechargement). */
export function initialiserI18n(): typeof i18next {
  if (!initialise) {
    void i18next.use(initReactI18next).init({
      lng: LANGUE_PAR_DEFAUT,
      fallbackLng: LANGUE_PAR_DEFAUT,
      resources: {
        fr: { translation: fr },
        en: { translation: en },
      },
      interpolation: { escapeValue: false },
      react: { useSuspense: false },
    });
    initialise = true;
  }
  return i18next;
}

initialiserI18n();

export default i18next;
