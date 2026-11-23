import { z } from 'zod';
import { TelephoneSchema, RoleSchema } from './commun';

/* ---------------------------------------------------------------------------
 * UC-01 à UC-03 — compte, OTP, connexion, jetons.
 * ------------------------------------------------------------------------- */

/** L'inscription publique est réservée aux ménages et aux collecteurs ;
 * opérateurs et administrateurs sont créés par l'administrateur. */
export const InscriptionSchema = z.object({
  nom: z.string().min(2).max(120),
  telephone: z.string().min(9).max(20),
  motDePasse: z.string().min(8).max(128),
  role: z.enum(['MENAGE', 'COLLECTEUR']),
});
export type Inscription = z.infer<typeof InscriptionSchema>;

export const VerificationOtpSchema = z.object({
  telephone: z.string().min(9).max(20),
  code: z.string().length(6),
});
export type VerificationOtp = z.infer<typeof VerificationOtpSchema>;

export const ConnexionSchema = z.object({
  telephone: z.string().min(9).max(20),
  motDePasse: z.string().min(8).max(128),
});
export type Connexion = z.infer<typeof ConnexionSchema>;

export const RafraichissementSchema = z.object({
  rafraichissement: z.string().min(20),
});
export type Rafraichissement = z.infer<typeof RafraichissementSchema>;

export const ReinitialisationMotDePasseSchema = z.object({
  telephone: z.string().min(9).max(20),
  code: z.string().length(6),
  motDePasse: z.string().min(8).max(128),
});
export type ReinitialisationMotDePasse = z.infer<typeof ReinitialisationMotDePasseSchema>;

/** Réponse d'authentification : jeton court + jeton de rafraîchissement. */
export interface ReponseAuthDTO {
  jeton: string;
  rafraichissement: string;
  role: z.infer<typeof RoleSchema>;
  utilisateurId: string;
  telephone: string;
  nom: string;
}

/** Réponse de vérification OTP (le code est répété en mode démonstration uniquement). */
export interface ReponseOtpDTO {
  verifie: boolean;
  codeDemo?: string;
}
