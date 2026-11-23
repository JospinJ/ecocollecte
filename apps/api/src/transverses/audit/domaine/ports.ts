/**
 * Transversale Audit et journal (T-AUD) — règle n° 16 :
 * toute opération sensible (tarif, rôle, suppression, accès aux données
 * personnelles) est journalisée : acteur, date, cible, valeur avant/après.
 */

export const JOURNAL_AUDIT = Symbol('JOURNAL_AUDIT');

export interface EntreeJournal {
  acteurId: string;
  acteurNom: string;
  action: string;
  cible: string;
  valeurAvant?: string;
  valeurApres?: string;
  horodatage: Date;
}

export interface JournalAudit {
  journaliser(entree: EntreeJournal): Promise<void>;
  consulter(filtre?: { acteurId?: string; action?: string; limite?: number }): Promise<EntreeJournal[]>;
}
