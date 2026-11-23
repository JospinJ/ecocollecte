import { z } from 'zod';
import { IdLibreSchema } from './commun';

/* ---------------------------------------------------------------------------
 * UC-10, UC-11 — points de récompense et contreparties.
 * ------------------------------------------------------------------------- */

export const UtilisationRecompenseSchema = z.object({
  code: z.string().min(2).max(32),
});
export type UtilisationRecompense = z.infer<typeof UtilisationRecompenseSchema>;

export interface OperationPointsDTO {
  id: string;
  sens: 'CREDIT' | 'DEBIT';
  points: number;
  motif: string;
  date: string;
}

export interface CompteRecompenseDTO {
  menageId: string;
  solde: number;
  cumulTotal: number;
}

export interface RecompenseDTO {
  code: string;
  libelle: string;
  coutPoints: number;
  type: 'REMISE' | 'OBJET' | 'SERVICE';
  stock: number;
}
