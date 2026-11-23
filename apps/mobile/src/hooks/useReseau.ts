import { useEffect, useRef } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { useMagasinSynchro } from '../etat/magasins';
import { synchroniserMaintenant } from '../donnees/conteneur';

/* ---------------------------------------------------------------------------
 * Détection du réseau — monté une seule fois dans app/_layout.tsx.
 *
 *  - publie l'état « en ligne / hors ligne » dans le magasin de synchronisation
 *    (affiché par le bandeau de chaque écran du collecteur) ;
 *  - à la RECONNEXION, déclenche le rejeu de la file d'envoi (outbox) :
 *    les opérations saisies hors ligne partent automatiquement, dans
 *    l'ordre chronologique, avec leur clé d'idempotence.
 * ------------------------------------------------------------------------- */

export function useReseau(): void {
  const etatPrecedent = useRef<boolean | null>(null);

  useEffect(() => {
    const desabonner = NetInfo.addEventListener((etat) => {
      const enLigne = etat.isConnected === true && etat.isInternetReachable !== false;
      useMagasinSynchro.getState().definirEnLigne(enLigne);

      // Transition « hors ligne -> en ligne » : envoi immédiat de la file.
      if (enLigne && etatPrecedent.current === false) {
        void synchroniserMaintenant().catch(() => undefined);
      }
      etatPrecedent.current = enLigne;
    });
    return () => desabonner();
  }, []);
}
