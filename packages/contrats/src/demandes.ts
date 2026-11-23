import { z } from 'zod';
import {
  CreneauSchema,
  IdLibreSchema,
  MoyenPaiementSchema,
  StatutDemandeSchema,
  TypeDemandeSchema,
} from './commun';

/* ---------------------------------------------------------------------------
 * UC-04, UC-07, UC-08 — demande de collecte, suivi, confirmation, évaluation.
 * ------------------------------------------------------------------------- */

export const CreationDemandeSchema = z.object({
  domicileId: IdLibreSchema,
  /** Une demande immédiate déroge au délai minimal de créneau (règle n° 3). */
  immediate: z.boolean().optional(),
  creneau: CreneauSchema.optional(),
  quantiteEstimee: z.number().int().min(1).max(50),
  /** Moyen de paiement choisi pour une demande payable à l'unité. */
  moyenPaiement: MoyenPaiementSchema.optional(),
});
export type CreationDemande = z.infer<typeof CreationDemandeSchema>;

export const AnnulationDemandeSchema = z.object({
  motif: z.string().min(3).max(200),
});
export type AnnulationDemande = z.infer<typeof AnnulationDemandeSchema>;

export const ConfirmationDemandeSchema = z.object({
  codeConfirmation: z.string().length(6),
});
export type ConfirmationDemande = z.infer<typeof ConfirmationDemandeSchema>;

export const EvaluationSchema = z.object({
  note: z.number().int().min(1).max(5),
  commentaire: z.string().max(500).optional(),
});
export type Evaluation = z.infer<typeof EvaluationSchema>;

export interface DemandeDTO {
  id: string;
  menageId: string;
  domicileId: string;
  quartierId: string;
  quartierNom: string;
  type: z.infer<typeof TypeDemandeSchema>;
  statut: z.infer<typeof StatutDemandeSchema>;
  creneau: { debut: string; fin: string };
  immediate: boolean;
  quantiteEstimee: number;
  montant: number;
  /** Version de la grille tarifaire figée à la création (règle n° 11). */
  grilleVersion: number;
  collecteurId?: string;
  collecteurNom?: string;
  /** Diffusion aux collecteurs : différée jusqu'à encaissement (règle n° 4). */
  diffuseeAuxCollecteurs: boolean;
  creeLe: string;
}

/** Filtres de consultation des demandes. */
export const FiltreDemandesSchema = z.object({
  statut: StatutDemandeSchema.optional(),
  quartier: z.string().optional(),
  menage: z.string().optional(),
  page: z.number().int().min(1).optional(),
  taille: z.number().int().min(1).max(100).optional(),
});
export type FiltreDemandes = z.infer<typeof FiltreDemandesSchema>;

/** Suivi temps réel d'une demande (canal WebSocket « demande:statut »). */
export interface SuiviDemandeDTO {
  demandeId: string;
  statut: z.infer<typeof StatutDemandeSchema>;
  collecteur?: {
    id: string;
    nom: string;
    telephone: string;
    position?: { latitude: number; longitude: number };
    distanceMetres?: number;
  };
  delaiEstimeMinutes?: number;
  majLe: string;
}
