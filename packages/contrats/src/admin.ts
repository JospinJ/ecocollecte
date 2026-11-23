import { z } from 'zod';
import { DateIsoSchema, IdLibreSchema, PolygoneSchema, RoleSchema } from './commun';

/* ---------------------------------------------------------------------------
 * UC-21 à UC-24 — comptes, quartiers, paramètres, intégrations, journaux.
 * ------------------------------------------------------------------------- */

export const CreationCompteSchema = z.object({
  nom: z.string().min(2).max(120),
  telephone: z.string().min(9).max(20),
  role: RoleSchema,
  motDePasse: z.string().min(8).max(128),
  quartierId: IdLibreSchema.optional(),
  raisonSociale: z.string().min(2).max(160).optional(),
});
export type CreationCompte = z.infer<typeof CreationCompteSchema>;

export const MiseAJourCompteSchema = z.object({
  statut: z.enum(['ACTIF', 'SUSPENDU']).optional(),
  niveau: z.enum(['STANDARD', 'SENIOR']).optional(),
  quartierId: IdLibreSchema.optional(),
});
export type MiseAJourCompte = z.infer<typeof MiseAJourCompteSchema>;

export const CreationQuartierSchema = z.object({
  nom: z.string().min(2).max(80),
  /** Limites tracées sur la carte de la console (polygone GeoJSON). */
  limites: PolygoneSchema,
  operateurId: IdLibreSchema.optional(),
});
export type CreationQuartier = z.infer<typeof CreationQuartierSchema>;

export const OuvertureQuartierSchema = z.object({
  ouvertAuService: z.boolean(),
});
export type OuvertureQuartier = z.infer<typeof OuvertureQuartierSchema>;

export const MiseAJourParametresSchema = z.object({
  rayonVerificationMetres: z.number().int().min(20).max(1000).optional(),
  delaiConfirmationAutomatiqueHeures: z.number().int().min(1).max(72).optional(),
  baremePoints: z
    .object({
      pointsParCollecte: z.number().int().min(0).max(100),
      pointsParEvaluation: z.number().int().min(0).max(100),
    })
    .optional(),
  heureDebutNotifications: z.number().int().min(0).max(23).optional(),
  heureFinNotifications: z.number().int().min(1).max(24).optional(),
  paiementApresServiceParDefaut: z.boolean().optional(),
});
export type MiseAJourParametres = z.infer<typeof MiseAJourParametresSchema>;

export interface QuartierDTO {
  id: string;
  nom: string;
  ouvertAuService: boolean;
  operateurId?: string;
  limites: z.infer<typeof PolygoneSchema>;
}

export interface ParametresDTO {
  rayonVerificationMetres: number;
  delaiConfirmationAutomatiqueHeures: number;
  baremePoints: { pointsParCollecte: number; pointsParEvaluation: number };
  heureDebutNotifications: number;
  heureFinNotifications: number;
  paiementApresServiceParDefaut: boolean;
}

export interface EtatIntegrationsDTO {
  passerellePaiementActive: 'simulee' | 'momo' | 'orange';
  passerellesInstallees: { moyen: string; active: boolean }[];
  scenarioImpose?: string;
  tauxEchec: number;
  codesOtpRecents: { telephone: string; code: string; emisLe: string; consomme: boolean }[];
  notificationsRecues: { destinataire: string; canal: string; message: string; emisLe: string }[];
}

export interface EntreeJournalDTO {
  id: string;
  acteurId: string;
  acteurNom: string;
  action: string;
  cible: string;
  valeurAvant?: string;
  valeurApres?: string;
  horodatage: string;
}

export interface SauvegardeDTO {
  id: string;
  emisLe: string;
  tailleMo: number;
  statut: 'TERMINEE' | 'EN_COURS' | 'ECHEC';
}
