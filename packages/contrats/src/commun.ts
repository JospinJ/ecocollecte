import { z } from 'zod';

/* ---------------------------------------------------------------------------
 * Types communs : énumérations du domaine, identifiants, position, créneau,
 * format d'erreur de l'API. Tout ce qui est validé à l'identique sur le
 * mobile, la console et le serveur vit ici.
 * ------------------------------------------------------------------------- */

export const RoleSchema = z.enum(['MENAGE', 'COLLECTEUR', 'OPERATEUR', 'ADMINISTRATEUR']);
export type Role = z.infer<typeof RoleSchema>;

export const StatutDemandeSchema = z.enum([
  'EN_ATTENTE',
  'AFFECTEE',
  'EN_COURS',
  'REALISEE',
  'CONFIRMEE',
  'ANNULEE',
  'NON_HONOREE',
]);
export type StatutDemande = z.infer<typeof StatutDemandeSchema>;

export const TypeDemandeSchema = z.enum(['PONCTUELLE', 'ABONNEMENT', 'PASSAGE_PLANIFIE']);
export type TypeDemande = z.infer<typeof TypeDemandeSchema>;

export const StatutPaiementSchema = z.enum([
  'INITIE',
  'EN_COURS',
  'CONFIRME',
  'ECHOUE',
  'REMBOURSE',
]);
export type StatutPaiement = z.infer<typeof StatutPaiementSchema>;

export const MoyenPaiementSchema = z.enum(['MOMO', 'ORANGE_MONEY', 'ESPECES', 'POINTS']);
export type MoyenPaiement = z.infer<typeof MoyenPaiementSchema>;

export const MotifDifficulteSchema = z.enum([
  'USAGER_ABSENT',
  'DOMICILE_INACCESSIBLE',
  'DECHETS_NON_CONFORMES',
  'PANNE',
  'AUTRE',
]);
export type MotifDifficulte = z.infer<typeof MotifDifficulteSchema>;

export const PeriodiciteSchema = z.enum([
  'QUOTIDIENNE',
  'BIHEBDOMADAIRE',
  'HEBDOMADAIRE',
  'MENSUELLE',
]);
export type Periodicite = z.infer<typeof PeriodiciteSchema>;

export const StatutPassageSchema = z.enum([
  'PLANIFIE',
  'PUBLIE',
  'EN_COURS',
  'TERMINE',
  'ANNULE',
]);
export type StatutPassage = z.infer<typeof StatutPassageSchema>;

export const SensOperationSchema = z.enum(['CREDIT', 'DEBIT']);
export type SensOperation = z.infer<typeof SensOperationSchema>;

/** Identifiant métier : préfixe texte + uuid. */
export const IdSchema = z.string().regex(/^[a-z]+_[0-9a-f-]{6,}$/);
export const IdLibreSchema = z.string().min(1).max(64);

export const DateIsoSchema = z.string().datetime({ offset: true });
export const TelephoneSchema = z.string().regex(/^\+2376\d{8}$/);

/** Position GPS : validation partagée mobile/serveur. */
export const PositionSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  precision: z.number().min(0).max(5000),
});
export type PositionDTO = z.infer<typeof PositionSchema>;

/** Créneau transmis en deux instants ISO. */
export const CreneauSchema = z.object({
  debut: DateIsoSchema,
  fin: DateIsoSchema,
});
export type CreneauDTO = z.infer<typeof CreneauSchema>;

/** Polygone de quartier, en GeoJSON (anneau de points [lon, lat]). */
export const PolygoneSchema = z.object({
  type: z.literal('Polygon'),
  coordinates: z.array(z.array(z.tuple([z.number(), z.number()]))).min(1),
});
export type Polygone = z.infer<typeof PolygoneSchema>;

/** Format d'erreur de l'API : toujours { code, message, details }. */
export interface ErreurApiDTO {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

/** Réponse paginée standard. */
export interface PageDTO<T> {
  elements: T[];
  total: number;
  page: number;
  taille: number;
}

/** Format des réponses réussies. */
export interface ReponseSuccesDTO<T> {
  donnees: T;
}
