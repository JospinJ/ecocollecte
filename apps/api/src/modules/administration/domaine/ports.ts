import type { Quartier } from './entites';

/* Ports du module Administration (M-ADM) — UC-21 à UC-24. */

export const DEPOT_QUARTIERS = Symbol('DEPOT_QUARTIERS');
export const DEPOT_PARAMETRES = Symbol('DEPOT_PARAMETRES');
export const GESTION_COMPTES = Symbol('GESTION_COMPTES');
export const DEPOT_SAUVEGARDES = Symbol('DEPOT_SAUVEGARDES');
export const SERVICE_SAUVEGARDE = Symbol('SERVICE_SAUVEGARDES');

export interface DepotQuartiers {
  enregistrer(quartier: Quartier): Promise<void>;
  parId(id: string): Promise<Quartier | null>;
  lister(): Promise<Quartier[]>;
  /** Zones demandées mais non desservies (règle n° 1) : alimente l'ouverture. */
  zonesDemandees(): Promise<Array<{ latitude: number | null; longitude: number | null; quartierId: string | null; horodatage: Date }>>;
}

export interface DepotParametres {
  lire<T>(cle: string): Promise<T | null>;
  ecrire(cle: string, valeur: unknown): Promise<void>;
  tout(): Promise<Record<string, unknown>>;
}

/** Gestion des comptes (UC-21) — interface étroite, persistance partagée. */
export interface GestionComptes {
  creer(donnees: {
    nom: string;
    telephone: string;
    role: 'MENAGE' | 'COLLECTEUR' | 'OPERATEUR' | 'ADMINISTRATEUR';
    motDePasseHache: string;
    quartierId?: string;
    raisonSociale?: string;
    niveau?: 'STANDARD' | 'SENIOR';
  }): Promise<string>;
  changerStatut(id: string, statut: 'ACTIF' | 'SUSPENDU'): Promise<boolean>;
  lister(role?: string): Promise<Array<{ id: string; nom: string; telephone: string; role: string; statut: string }>>;
}

export interface DepotSauvegardes {
  enregistrer(entree: { id: string; emisLe: Date; tailleMo: number; statut: 'TERMINEE' | 'EN_COURS' | 'ECHEC' }): Promise<void>;
  lister(): Promise<Array<{ id: string; emisLe: Date; tailleMo: number; statut: string }>>;
}

/** UC-24 — sauvegardes : la sauvegarde physique est documentée (pg_dump). */
export interface ServiceSauvegarde {
  lancer(): Promise<{ id: string; statut: 'TERMINEE' | 'EN_COURS' | 'ECHEC'; tailleMo: number }>;
}
