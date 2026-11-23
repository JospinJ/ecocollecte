import type { Position } from '@ecocollecte/noyau';
import type { Abonnement, Formule, StatutDemande, TypeDemande } from './entites';
import type { DemandeCollecte } from './entites';
import type { ServiceTarification } from '../../paiement/domaine/ports';

/* ---------------------------------------------------------------------------
 * Ports du module Demande et abonnement (M-DEM) — UC-04 à UC-08.
 * Interfaces étroites dictées par les besoins des clients (ségrégation).
 * ------------------------------------------------------------------------- */

export const LECTURE_DEMANDES = Symbol('LECTURE_DEMANDES');
export const ECRITURE_DEMANDES = Symbol('ECRITURE_DEMANDES');
export const LECTURE_QUARTIERS_DEMANDE = Symbol('LECTURE_QUARTIERS_DEMANDE');
export const LECTURE_IMPAYES = Symbol('LECTURE_IMPAYES');
export const DEPOT_ABONNEMENTS = Symbol('DEPOT_ABONNEMENTS');
export const DEPOT_FORMULES = Symbol('DEPOT_FORMULES');
export const DEPOT_ZONES_DEMANDEES = Symbol('DEPOT_ZONES_DEMANDEES');
export const DEPOT_INSCRIPTIONS_PASSAGE = Symbol('DEPOT_INSCRIPTIONS_PASSAGE');
export const LECTURE_PASSAGES_DEMANDE = Symbol('LECTURE_PASSAGES_DEMANDE');
export const LECTURE_COLLECTES_DEMANDE = Symbol('LECTURE_COLLECTES_DEMANDE');
export const NOTIFICATEUR_DEMANDE = Symbol('NOTIFICATEUR_DEMANDE');
export const SERVICE_TARIFICATION_DEMANDE = Symbol('SERVICE_TARIFICATION_DEMANDE');

export interface FiltreDemandes {
  statut?: StatutDemande;
  quartierId?: string;
  menageId?: string;
  collecteurId?: string;
}

export interface LectureDemandes {
  parId(id: string): Promise<DemandeCollecte | null>;
  lister(filtre?: FiltreDemandes): Promise<DemandeCollecte[]>;
  /** Nombre de demandes ponctuelles en attente d'un ménage (règle n° 2). */
  enAttentePonctuelles(menageId: string): Promise<number>;
}

export interface EcritureDemandes {
  enregistrer(demande: DemandeCollecte): Promise<void>;
}

/** Lecture du quartier, pour la couverture du service (règle n° 1) et le paiement après service (règle n° 4). */
export interface LectureQuartiersDemande {
  quartierContenant(position: Position): Promise<{ id: string; nom: string; ouvert: boolean } | null>;
  paiementApresService(quartierId: string): Promise<boolean>;
  nomDuQuartier(quartierId: string): Promise<string | null>;
}

/** Lecture des impayés bloquants — persistance partagée avec le module paiement. */
export interface LectureImpayes {
  impayesBloquants(menageId: string): Promise<Array<{ montant: number }>>;
}

export interface DepotAbonnements {
  enregistrer(abonnement: Abonnement): Promise<void>;
  parId(id: string): Promise<Abonnement | null>;
  parMenage(menageId: string): Promise<Abonnement[]>;
  /** Abonnement actif couvrant ce domicile (règle n° 5). */
  actifPourDomicile(domicileId: string): Promise<Abonnement | null>;
}

export interface DepotFormules {
  lister(): Promise<Formule[]>;
  parId(id: string): Promise<Formule | null>;
}

/** Zones demandées mais non desservies (règle n° 1) : alimente l'ouverture future de quartiers. */
export interface DepotZonesDemandees {
  enregistrer(entree: {
    position?: { latitude: number; longitude: number };
    quartierId?: string;
    horodatage: Date;
  }): Promise<void>;
}

export interface DepotInscriptionsPassage {
  enregistrer(menageId: string, passageId: string): Promise<void>;
  parMenage(menageId: string): Promise<string[]>;
}

/** Calendrier de collecte du quartier : passages publiés (UC-05). */
export interface LecturePassagesDemande {
  publiesParQuartier(quartierId: string): Promise<
    Array<{ passageId: string; date: Date; plage: string; statut: string }>
  >;
}

/** Lecture de la collecte rattachée à une demande — persistance partagée avec le module collecte. */
export interface LectureCollectesDemande {
  parDemande(demandeId: string): Promise<{
    codeConfirmation: string;
    confirmee: boolean;
    horodatage: Date;
  } | null>;
}

/** Notification des collecteurs disponibles du quartier (via la transversale notification). */
export interface NotificateurDemande {
  notifierCollecteursDisponibles(quartierId: string, resume: {
    demandeId: string;
    quartierNom: string;
    creneau: string;
    quantite: number;
  }): Promise<void>;
}

/** Tarification en vigueur — interface publiée par le module paiement. */
export type { ServiceTarification };

export type { TypeDemande };
