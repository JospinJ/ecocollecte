import { z } from 'zod';
import { DateIsoSchema, IdLibreSchema, MotifDifficulteSchema, PositionSchema } from './commun';

/* ---------------------------------------------------------------------------
 * UC-12 à UC-15 — disponibilité, missions, preuves de collecte, difficultés,
 * et lot d'opérations hors ligne (règle d'idempotence n° 12).
 * ------------------------------------------------------------------------- */

export const BasculeDisponibiliteSchema = z.object({
  disponible: z.boolean(),
});
export type BasculeDisponibilite = z.infer<typeof BasculeDisponibiliteSchema>;

export const AcceptationMissionSchema = z.object({
  accepter: z.boolean(),
});
export type AcceptationMission = z.infer<typeof AcceptationMissionSchema>;

/** Enregistrement d'une collecte — l'horodatage est celui de la SAISIE sur le terrain (règle n° 13). */
export const EnregistrementCollecteSchema = z.object({
  demandeId: IdLibreSchema,
  quantiteReelle: z.number().int().min(1).max(200),
  horodatageSaisie: DateIsoSchema,
  position: PositionSchema,
  photoRef: z.string().max(300).optional(),
  /** Code remis au ménage sur le terrain (saisie hors ligne) : le serveur le conserve. */
  codeConfirmation: z.string().regex(/^\d{6}$/).optional(),
});
export type EnregistrementCollecte = z.infer<typeof EnregistrementCollecteSchema>;

export const SignalementDifficulteSchema = z.object({
  demandeId: IdLibreSchema,
  motif: MotifDifficulteSchema,
  commentaire: z.string().max(500).optional(),
  horodatageSaisie: DateIsoSchema,
  position: PositionSchema.optional(),
  photoRef: z.string().max(300).optional(),
});
export type SignalementDifficulte = z.infer<typeof SignalementDifficulteSchema>;

/** Une opération différée, née du terrain, rejouée par l'application du collecteur. */
export const OperationHorsLigneSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('DISPONIBILITE'),
    disponible: z.boolean(),
    horodatageSaisie: DateIsoSchema,
  }),
  EnregistrementCollecteSchema.extend({ type: z.literal('COLLECTE') }),
  SignalementDifficulteSchema.extend({ type: z.literal('DIFFICULTE') }),
]);
export type OperationHorsLigne = z.infer<typeof OperationHorsLigneSchema>;

export const LotSynchronisationSchema = z.object({
  operations: z
    .array(z.object({ cle: z.string().min(8).max(64) }).and(OperationHorsLigneSchema))
    .min(1)
    .max(100),
});
export type LotSynchronisation = z.infer<typeof LotSynchronisationSchema>;

export type StatutResultatSynchronisation = 'ACCEPTÉ' | 'DEJA_TRAITE' | 'EN_ARBITRAGE' | 'REJETE';

export interface ResultatSynchronisationDTO {
  cle: string;
  statut: StatutResultatSynchronisation;
  message?: string;
  id?: string;
}

export interface LotSynchronisationReponseDTO {
  resultats: ResultatSynchronisationDTO[];
}

export interface MissionDTO {
  demandeId: string;
  menageNom: string;
  menageTelephone: string;
  domicile: {
    position: { latitude: number; longitude: number };
    repereAcces: string;
    quartierNom: string;
  };
  creneau: { debut: string; fin: string };
  quantiteEstimee: number;
  statut: string;
  distanceMetres?: number;
}

export interface CollecteDTO {
  id: string;
  demandeId: string;
  collecteurId: string;
  horodatage: string;
  position: { latitude: number; longitude: number; precision: number };
  quantiteReelle: number;
  photoRef?: string;
  codeConfirmation: string;
  confirmee: boolean;
  /** Marquée « à vérifier » si l'écart au domicile dépasse le rayon admis (règle n° 6). */
  aVerifier: boolean;
}

export interface DifficulteDTO {
  id: string;
  demandeId: string;
  motif: z.infer<typeof MotifDifficulteSchema>;
  commentaire?: string;
  horodatage: string;
  position?: { latitude: number; longitude: number };
  photoRef?: string;
}
