import type { Resolver } from 'react-hook-form';
import type { ZodType } from 'zod';

/* ---------------------------------------------------------------------------
 * Pont React Hook Form <-> Zod sans dépendance @hookform/resolvers :
 * le projet ne déclare que react-hook-form et zod, le résolveur est écrit
 * ici (fonction pure, testable). Les messages d'erreur de Zod sont en
 * français : ils sont fournis par chaque schéma d'écran.
 * ------------------------------------------------------------------------- */

/** Construit un résolveur React Hook Form à partir d'un schéma Zod. */
export function resolverZod<TValeurs extends Record<string, unknown>>(
  schema: ZodType<TValeurs>,
): Resolver<TValeurs> {
  return (valeurs) => {
    const resultat = schema.safeParse(valeurs);
    if (resultat.success) {
      return { values: resultat.data, errors: {} };
    }
    const erreurs: Record<string, { type: string; message: string }> = {};
    for (const probleme of resultat.error.issues) {
      const champ = probleme.path.join('.') || 'racine';
      if (!erreurs[champ]) {
        erreurs[champ] = { type: 'validation', message: probleme.message };
      }
    }
    return { values: {}, errors: erreurs };
  };
}
