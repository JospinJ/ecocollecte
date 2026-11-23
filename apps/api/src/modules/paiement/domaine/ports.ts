import type { Montant, Reference, Telephone } from '@ecocollecte/noyau';
import type {
  CompteRecompense,
  GrilleTarifaire,
  OperationPoints,
  Paiement,
  Recompense,
  StatutPaiement,
} from './entites';

/* ---------------------------------------------------------------------------
 * Ports du module Paiement et récompenses (M-PAI).
 * Le domaine ne connaît qu'une interface de paiement : chaque opérateur est
 * un adaptateur interchangeable (principe ouvert/fermé du dossier de conception).
 * ------------------------------------------------------------------------- */

export const PASSERELLES = Symbol('PASSERELLES');
export const LECTURE_PAIEMENTS = Symbol('LECTURE_PAIEMENTS');
export const ECRITURE_PAIEMENTS = Symbol('ECRITURE_PAIEMENTS');
export const DEPOT_GRILLES = Symbol('DEPOT_GRILLES');
export const DEPOT_COMPTES_POINTS = Symbol('DEPOT_COMPTES_POINTS');
export const DEPOT_OPERATIONS_POINTS = Symbol('DEPOT_OPERATIONS_POINTS');
export const DEPOT_RECOMPENSES = Symbol('DEPOT_RECOMPENSES');
export const CONFIGURATION_SIMULATION = Symbol('CONFIGURATION_SIMULATION');
export const BAREME_POINTS = Symbol('BAREME_POINTS');
export const SERVICE_TARIFICATION = Symbol('SERVICE_TARIFICATION');
export const LECTURE_COMPTE_POINTS = Symbol('LECTURE_COMPTE_POINTS');
export const LECTURE_DEMANDES_PAIEMENT = Symbol('LECTURE_DEMANDES_PAIEMENT');
export const LECTURE_MENAGES_PAIEMENT = Symbol('LECTURE_MENAGES_PAIEMENT');

/** Transaction vue côté passerelle : référence externe + statut. */
export interface Transaction {
  reference: string;
  statut: 'INITIE' | 'EN_COURS' | 'CONFIRME' | 'ECHOUE' | 'REMBOURSE';
}

/**
 * Port primaire du paiement : toute passerelle (MTN MoMo, Orange Money,
 * simulation, espèces) implémente ce contrat. Aucun « switch » sur le
 * fournisseur n'existe dans le domaine — ajouter un opérateur = ajouter une
 * implémentation à cette liste.
 */
export interface PasserellePaiement {
  moyen(): 'MOMO' | 'ORANGE_MONEY' | 'ESPECES' | 'POINTS';
  initier(montant: Montant, telephone: Telephone): Promise<Transaction>;
  statut(reference: Reference): Promise<'INITIE' | 'EN_COURS' | 'CONFIRME' | 'ECHOUE' | 'REMBOURSE'>;
}

/**
 * Capacité optionnelle isolée dans une interface séparée (substitution de
 * Liskov) : seules les passerelles qui savent rembourser l'implémentent.
 * Le code appelant teste une capacité, jamais une classe concrète.
 */
export interface PasserelleRemboursable extends PasserellePaiement {
  rembourser(reference: Reference): Promise<{ referenceAvoir: string }>;
}

export function estRemboursable(
  passerelle: PasserellePaiement,
): passerelle is PasserelleRemboursable {
  return typeof (passerelle as PasserelleRemboursable).rembourser === 'function';
}

export interface LecturePaiements {
  parId(id: string): Promise<Paiement | null>;
  parReference(reference: string): Promise<Paiement | null>;
  parStatut(statut: StatutPaiement): Promise<Paiement[]>;
  impayesBloquants(menageId: string): Promise<Paiement[]>;
}

export interface EcriturePaiements {
  enregistrer(paiement: Paiement): Promise<void>;
}

export interface DepotGrilles {
  active(): Promise<GrilleTarifaire | null>;
  enregistrer(grille: GrilleTarifaire): Promise<void>;
  parVersion(version: number): Promise<GrilleTarifaire | null>;
  lister(): Promise<GrilleTarifaire[]>;
}

export interface DepotComptesPoints {
  parMenage(menageId: string): Promise<CompteRecompense | null>;
  enregistrer(compte: CompteRecompense): Promise<void>;
}

export interface DepotOperationsPoints {
  enregistrer(operation: OperationPoints): Promise<void>;
  historique(menageId: string): Promise<OperationPoints[]>;
}

export interface DepotRecompenses {
  lister(): Promise<Recompense[]>;
  parCode(code: string): Promise<Recompense | null>;
  enregistrer(recompense: Recompense): Promise<void>;
}

/** Interface publiée pour le module Demande : tarification en vigueur (règle n° 11). */
export interface ServiceTarification {
  tarifPour(
    quartierId: string,
    typeService: 'PONCTUELLE' | 'ABONNEMENT',
  ): Promise<{ prix: number; version: number; supplements: Array<{ libelle: string; prix: number }> } | null>;
}

/** Interface publiée pour le module Identité : solde de points du ménage. */
export interface LectureComptePoints {
  soldeDe(menageId: string): Promise<{ solde: number; cumulTotal: number } | null>;
}

/** Barème des points — surchargeable en base par l'administrateur. */
export interface BaremePoints {
  pointsParCollecte(): Promise<number>;
  pointsParEvaluation(): Promise<number>;
}

/** Scénarios imposables par le panneau de simulation (section 5.1 du cahier des charges). */
export type ScenarioSimulation = 'SUCCES' | 'SOLDE_INSUFFISANT' | 'DELAI_ATTENTE' | 'DOUBLE_DEBIT';

/** État du panneau de simulation de la passerelle. */
export interface ConfigurationSimulation {
  imposerScenario(scenario: ScenarioSimulation | null, tauxEchec?: number): Promise<void>;
  consommerScenarioImpose(): Promise<ScenarioSimulation | null>;
  lireScenarioImpose(): Promise<ScenarioSimulation | null>;
  lireTauxEchec(): Promise<number>;
}

/** Lecture étroite d'une demande, pour l'initiation d'un paiement (port local, persistance partagée). */
export interface LectureDemandesPaiement {
  parId(id: string): Promise<{
    id: string;
    menageId: string;
    montant: number;
    statut: string;
  } | null>;
}

/** Lecture étroite d'un ménage (téléphone), pour l'initiation d'un paiement. */
export interface LectureMenagesPaiement {
  menageParId(id: string): Promise<{ id: string; telephone: string } | null>;
}
