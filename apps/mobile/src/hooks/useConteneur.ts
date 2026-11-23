import { useEffect, useState } from 'react';
import { obtenirConteneur } from '../donnees/conteneur';
import type { Conteneur } from '../donnees/conteneur';

/* ---------------------------------------------------------------------------
 * Accès au conteneur unique (base SQLite, client API, cas d'utilisation
 * locaux) depuis n'importe quel écran. Renvoie null tant que la base locale
 * n'est pas ouverte : les écrans affichent alors un état de chargement.
 * ------------------------------------------------------------------------- */

export function useConteneur(): Conteneur | null {
  const [conteneur, setConteneur] = useState<Conteneur | null>(null);

  useEffect(() => {
    let actif = true;
    obtenirConteneur()
      .then((instance) => {
        if (actif) {
          setConteneur(instance);
        }
      })
      .catch(() => {
        /* La base locale ne s'ouvre pas : les écrans concernés afficheront
         * une erreur explicite plutôt qu'un plantage silencieux. */
      });
    return () => {
      actif = false;
    };
  }, []);

  return conteneur;
}
