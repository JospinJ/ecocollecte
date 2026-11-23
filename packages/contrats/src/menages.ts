import { z } from 'zod';
import { PositionSchema, TelephoneSchema } from './commun';

/* ---------------------------------------------------------------------------
 * UC-01 / UC-03 — domiciles, profil et préférences du ménage.
 * ------------------------------------------------------------------------- */

export const CreationDomicileSchema = z.object({
  position: PositionSchema,
  repereAcces: z.string().min(3).max(200),
  /** Confirmé lorsque la précision GPS dépasse le seuil mais que l'usager valide. */
  confirmePrecisionFaible: z.boolean().optional(),
  pointRemise: z
    .object({
      libelle: z.string().min(3).max(120),
      position: PositionSchema,
    })
    .optional(),
});
export type CreationDomicile = z.infer<typeof CreationDomicileSchema>;

export const MiseAJourProfilSchema = z.object({
  nom: z.string().min(2).max(120).optional(),
  prefNotification: z.enum(['PUSH', 'SMS', 'AUCUNE']).optional(),
});
export type MiseAJourProfil = z.infer<typeof MiseAJourProfilSchema>;

export interface DomicileDTO {
  id: string;
  menageId: string;
  position: { latitude: number; longitude: number; precision: number };
  repereAcces: string;
  pointRemise?: { libelle: string; position: { latitude: number; longitude: number } };
  quartierId: string;
  quartierNom: string;
}

export interface UtilisateurDTO {
  id: string;
  nom: string;
  telephone: string;
  role: 'MENAGE' | 'COLLECTEUR' | 'OPERATEUR' | 'ADMINISTRATEUR';
  statut: 'EN_ATTENTE' | 'ACTIF' | 'SUSPENDU';
  creeLe: string;
}

export interface ProfilMenageDTO extends UtilisateurDTO {
  role: 'MENAGE';
  prefNotification: 'PUSH' | 'SMS' | 'AUCUNE';
  soldePoints: number;
  domiciles: DomicileDTO[];
}

export interface ProfilCollecteurDTO extends UtilisateurDTO {
  role: 'COLLECTEUR';
  disponible: boolean;
  capaciteJour: number;
  noteMoyenne: number;
  quartierId: string;
}
