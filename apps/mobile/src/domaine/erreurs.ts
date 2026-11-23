import { ErreurMetier } from '@ecocollecte/noyau';
import { ErreurApi } from '../donnees/client-api';

/* ---------------------------------------------------------------------------
 * Traduction des erreurs en message français affichable — quelle que soit
 * leur origine (API { code, message, details } ou métier du noyau).
 * ------------------------------------------------------------------------- */

/** Traduit une erreur inconnue en message utilisateur. */
export function formaterErreur(erreur: unknown, repli: string): string {
  if (erreur instanceof ErreurApi) {
    if (erreur.code === 'RESEAU_INDISPONIBLE') {
      return `${erreur.message} ${repli}`;
    }
    return erreur.message;
  }
  if (erreur instanceof ErreurMetier) {
    return erreur.message;
  }
  if (erreur instanceof Error && erreur.message && erreur.message.length < 200) {
    return erreur.message;
  }
  return repli;
}

/** Vrai lorsque l'erreur correspond à une absence de réseau. */
export function estErreurReseau(erreur: unknown): boolean {
  return erreur instanceof ErreurApi && erreur.code === 'RESEAU_INDISPONIBLE';
}

/** Traduit une ZodError en dictionnaire champ -> message (formulaires). */
export function traduireErreursZod(erreur: unknown): Record<string, string> {
  if (!erreur || typeof erreur !== 'object' || !('issues' in erreur)) {
    return {};
  }
  const champs: Record<string, string> = {};
  for (const probleme of (erreur as { issues: Array<{ path: Array<string | number>; message: string }> })
    .issues ?? []) {
    const champ = probleme.path.join('.');
    if (champ) {
      champs[champ] = probleme.message;
    }
  }
  return champs;
}
