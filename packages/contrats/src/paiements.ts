import { z } from 'zod';
import { IdLibreSchema, MoyenPaiementSchema, StatutPaiementSchema } from './commun';

/* ---------------------------------------------------------------------------
 * UC-09 — paiement mobile et espèces, rappel (webhook) de l'opérateur.
 * ------------------------------------------------------------------------- */

export const InitiationPaiementSchema = z.object({
  demandeId: IdLibreSchema.optional(),
  abonnementId: IdLibreSchema.optional(),
  moyen: MoyenPaiementSchema,
});
export type InitiationPaiement = z.infer<typeof InitiationPaiementSchema>;

/** Corps du rappel émis par un opérateur de paiement réel ou simulé. */
export const RappelOperateurSchema = z.object({
  reference: z.string().min(4).max(64),
  statut: StatutPaiementSchema,
  horodatage: z.string().datetime({ offset: true }),
  details: z.record(z.unknown()).optional(),
});
export type RappelOperateur = z.infer<typeof RappelOperateurSchema>;

export interface PaiementDTO {
  id: string;
  menageId: string;
  demandeId?: string;
  abonnementId?: string;
  montant: number;
  moyen: z.infer<typeof MoyenPaiementSchema>;
  reference: string;
  statut: z.infer<typeof StatutPaiementSchema>;
  horodatage: string;
  recu?: { numero: string; emisLe: string };
}

/** Scénarios que le panneau de simulation peut imposer à la prochaine transaction. */
export const ScenarioSimulationSchema = z.enum([
  'SUCCES',
  'SOLDE_INSUFFISANT',
  'DELAI_ATTENTE',
  'DOUBLE_DEBIT',
]);
export type ScenarioSimulation = z.infer<typeof ScenarioSimulationSchema>;

export const PanneauSimulationSchema = z.object({
  scenario: ScenarioSimulationSchema.optional(),
  tauxEchec: z.number().min(0).max(1).optional(),
});
export type PanneauSimulation = z.infer<typeof PanneauSimulationSchema>;
