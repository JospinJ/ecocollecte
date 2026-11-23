import type { Position, Telephone } from '@ecocollecte/noyau';
import type {
  Administrateur,
  Collecteur,
  Domicile,
  Menage,
  Operateur,
  Utilisateur,
} from './entites';

/* ---------------------------------------------------------------------------
 * Ports du module Identité et accès.
 * Le domaine ne connaît ici que des interfaces : l'infrastructure fournit les
 * adaptateurs (Prisma, scrypt, OTP simulé, jetons HMAC, résolution de quartier).
 * ------------------------------------------------------------------------- */

export const LECTURE_UTILISATEURS = Symbol('LECTURE_UTILISATEURS');
export const ECRITURE_UTILISATEURS = Symbol('ECRITURE_UTILISATEURS');
export const DEPOT_DOMICILES = Symbol('DEPOT_DOMICILES');
export const SERVICE_HACHAGE = Symbol('SERVICE_HACHAGE');
export const SERVICE_OTP = Symbol('SERVICE_OTP');
export const SERVICE_JETONS = Symbol('SERVICE_JETONS');
export const RESOLVEUR_QUARTIERS = Symbol('RESOLVEUR_QUARTIERS');

export interface LectureUtilisateurs {
  parTelephone(telephone: Telephone): Promise<Utilisateur | null>;
  parId(id: string): Promise<Utilisateur | null>;
  listerParRole(role: 'MENAGE' | 'COLLECTEUR' | 'OPERATEUR' | 'ADMINISTRATEUR'): Promise<Utilisateur[]>;
}

export interface EcritureUtilisateurs {
  enregistrer(utilisateur: Utilisateur): Promise<void>;
  creer(utilisateur: Utilisateur): Promise<void>;
}

export interface DepotDomiciles {
  enregistrer(domicile: Domicile): Promise<void>;
  parMenage(menageId: string): Promise<Domicile[]>;
  parId(id: string): Promise<Domicile | null>;
}

export interface ServiceHachage {
  hacher(motDePasse: string): Promise<string>;
  verifier(motDePasse: string, empreinte: string): Promise<boolean>;
}

/** Service OTP : génération, envoi (simulé), vérification, liste récente pour l'administrateur. */
export interface ServiceOtp {
  genererEtEnvoyer(telephone: Telephone): Promise<void>;
  verifier(telephone: Telephone, code: string): Promise<boolean>;
  /** Code en clair — uniquement exposé quand MODE_DEMO=true. */
  codeEnClairSiDemo(telephone: Telephone): string | null;
  listerRecents(): Array<{
    telephone: string;
    code: string;
    emisLe: Date;
    consomme: boolean;
  }>;
}

export interface IdentiteJetons {
  id: string;
  role: 'MENAGE' | 'COLLECTEUR' | 'OPERATEUR' | 'ADMINISTRATEUR';
  telephone: string;
  nom: string;
}

export interface PaireJetons {
  jeton: string;
  rafraichissement: string;
  identite: IdentiteJetons;
}

/** Jetons courts + jeton de rafraîchissement (aucune dépendance de cadriciel dans le domaine). */
export interface ServiceJetons {
  emettre(identite: IdentiteJetons): PaireJetons;
  verifierJeton(jeton: string): IdentiteJetons | null;
  renouveler(rafraichissement: string): PaireJetons | null;
}

/** Résolution du quartier ouvert contenant une position (implémenté via la géolocalisation transverse). */
export interface ResolveurQuartiers {
  quartierContenant(position: Position): Promise<{ id: string; nom: string } | null>;
  quartierOuvertContenant(position: Position): Promise<{ id: string; nom: string } | null>;
  nomDuQuartier(quartierId: string): Promise<string | null>;
}
