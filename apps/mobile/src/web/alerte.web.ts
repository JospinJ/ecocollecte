/// <reference lib="dom" />
import { Alert, type AlertButton } from 'react-native';

/* ---------------------------------------------------------------------------
 * Expo web : Alert.alert de react-native-web ne fait rien. On le remplace
 * par les boîtes du navigateur — window.alert pour un message simple,
 * window.confirm quand l'utilisateur doit choisir entre deux boutons.
 * ------------------------------------------------------------------------- */

Alert.alert = (titre: string, message?: string, boutons?: AlertButton[]) => {
  const texte = [titre, message].filter(Boolean).join('\n\n');
  const annulation = boutons?.find((bouton) => bouton.style === 'cancel');
  const action = boutons?.find((bouton) => bouton !== annulation);

  if (boutons && boutons.length > 1) {
    if (window.confirm(texte)) {
      action?.onPress?.();
    } else {
      annulation?.onPress?.();
    }
    return;
  }
  window.alert(texte);
  boutons?.[0]?.onPress?.();
};
