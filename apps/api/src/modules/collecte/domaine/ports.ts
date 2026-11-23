import type { Collecte, Difficulte, Evaluation, MotifDifficulte } from './entites';

/* ---------------------------------------------------------------------------
 * Ports du module Collecte terrain (M-COL) — UC-12 à UC-15.
 * Les écritures issues du terrain transitent par POST /missions/... ou par le
 * lot de synchronisation : toutes portent une clé d'idempotence (règle 12)
 * et l'horodatage de la saisie (règle 13).
 * ------------------------------------------------------------------------- */

export const ECRITURE_COLLECTES = Symbol('ECRITURE_COLLECTES');
export const LECTURE_COLLECTES = Symbol('LECTURE_COLLECTES');
export const DEPOT_DIFFICULTES = Symbol('DEPOT_DIFFICULTES');
export const DEPOT_EVALUATIONS = Symbol('DEPOT_EVALUATIONS');
export const MANIPULATION_DEMANDES = Symbol('MANIPULATION_DEMANDES');
export const LECTURE_MISSIONS = Symbol('LECTURE_MISSIONS');
export const GESTION_DISPONIBILITE = Symbol('GESTION_DISPONIBILITE');
export const LECTURE_DOMICILES_COLLECTE = Symbol('LECTURE_DOMICILES_COLLECTE');
export const COMPTEUR_DIFFICULTES = Symbol('COMPTEUR_DIFFICULTES');
export const SERVICE_CARTOGRAPHIE_COLLECTE = Symbol('SERVICE_CARTOGRAPHIE_COLLECTE');

export interface VueDemandeTerrain {
  id: string;
  menageId: string;
  statut: 'EN_ATTENTE' | 'AFFECTEE' | 'EN_COURS' | 'REALISEE' | 'CONFIRMEE' | 'ANNULEE' | 'NON_HONOREE';
  diffusee: boolean;
  quartierId: string;
  domicileId: string;
  creneau: { debut: string; fin: string };
  quantiteEstimee: number;
  collecteurId?: string | null;
}

/** Vue d'une mission pour le collecteur (demande diffusée ou déjà affectée). */
export interface VueMission {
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

/** Manipulation d'une demande, interface publiée par le module Demande. */
export interface ManipulationDemandes {
  trouver(demandeId: string): Promise<VueDemandeTerrain | null>;
  affecter(demandeId: string, collecteurId: string): Promise<boolean>;
  demarrer(demandeId: string): Promise<boolean>;
  realiser(demandeId: string, horodatage: Date): Promise<boolean>;
  marquerNonHonoree(demandeId: string): Promise<boolean>;
}

/** Missions d'un collecteur : disponibles dans son quartier + déjà affectées. */
export interface LectureMissions {
  missionsDuCollecteur(collecteurId: string): Promise<VueMission[]>;
}

/** Disponibilité du collecteur (UC-12) — interface publiée par le module Identité. */
export interface GestionDisponibilite {
  basculer(collecteurId: string, disponible: boolean): Promise<void>;
  quartierDuCollecteur(collecteurId: string): Promise<string | null>;
}

/** Position du domicile d'une demande (écart de la règle n° 6). */
export interface LectureDomicilesCollecte {
  positionDuDomicile(domicileId: string): Promise<{ latitude: number; longitude: number } | null>;
}

/** Compteur de difficultés d'un même domicile (règle n° 15). */
export interface CompteurDifficultes {
  compterParDomicile(domicileId: string, motif: MotifDifficulte): Promise<number>;
}

export interface EcritureCollectes {
  enregistrer(collecte: Collecte): Promise<void>;
}

export interface LectureCollectes {
  parDemande(demandeId: string): Promise<Collecte | null>;
  parCollecteur(collecteurId: string, horodatageMin?: Date): Promise<Collecte[]>;
}

export interface DepotDifficultes {
  enregistrer(difficulte: Difficulte): Promise<void>;
  parDemande(demandeId: string): Promise<Difficulte | null>;
}

export interface DepotEvaluations {
  enregistrer(evaluation: Evaluation): Promise<void>;
  parCollecte(collecteId: string): Promise<Evaluation | null>;
}
