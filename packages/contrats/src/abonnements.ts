import { z } from 'zod';
import { IdLibreSchema, PeriodiciteSchema } from './commun';

/* ---------------------------------------------------------------------------
 * UC-05, UC-06 — calendrier du quartier, abonnements, formules.
 * ------------------------------------------------------------------------- */

export const SouscriptionAbonnementSchema = z.object({
  formuleId: IdLibreSchema,
  domicileId: IdLibreSchema,
  moyenPaiement: z.enum(['MOMO', 'ORANGE_MONEY', 'ESPECES']),
});
export type SouscriptionAbonnement = z.infer<typeof SouscriptionAbonnementSchema>;

export interface FormuleDTO {
  id: string;
  code: string;
  libelle: string;
  periodicite: z.infer<typeof PeriodiciteSchema>;
  collectesIncluses: number;
  prix: number;
}

export interface AbonnementDTO {
  id: string;
  menageId: string;
  domicileId: string;
  formule: FormuleDTO;
  debut: string;
  fin: string;
  statut: 'EN_ATTENTE' | 'ACTIF' | 'SUSPENDU' | 'TERMINE';
  collectesRestantes: number;
}

/** Entrée du calendrier de collecte du quartier (passages publiés). */
export interface EvenementCalendrierDTO {
  passageId: string;
  quartierId: string;
  quartierNom: string;
  date: string;
  plage: string;
  statut: 'PLANIFIE' | 'PUBLIE' | 'EN_COURS' | 'TERMINE' | 'ANNULE';
}

/** Inscription à un passage planifié (« je serai présent » — UC-05). */
export const InscriptionPassageSchema = z.object({
  passageId: IdLibreSchema,
});
export type InscriptionPassage = z.infer<typeof InscriptionPassageSchema>;
