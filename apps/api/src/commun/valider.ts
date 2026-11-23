import type { ZodType } from 'zod';
import { ErreurMetier } from '@ecocollecte/noyau';

/**
 * Valide une entrée contre un schéma Zod partagé (packages/contrats) et
 * sort une erreur métier au format standard en cas d'échec. Le même schéma
 * valide la saisie sur le mobile : une seule source de vérité.
 */
export function valider<Sortie>(schema: ZodType<Sortie>, donnees: unknown): Sortie {
  const resultat = schema.safeParse(donnees);
  if (!resultat.success) {
    throw new ErreurMetier(
      'VALIDATION_INVALIDE',
      'Les données transmises ne respectent pas le contrat attendu.',
      {
        champs: resultat.error.issues.map((probleme) => ({
          chemin: probleme.path.join('.'),
          message: probleme.message,
        })),
      },
    );
  }
  return resultat.data;
}
