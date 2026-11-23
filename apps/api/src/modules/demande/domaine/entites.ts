import { Creneau, Montant } from '@ecocollecte/noyau';

export type StatutDemande =
  | 'EN_ATTENTE'
  | 'AFFECTEE'
  | 'EN_COURS'
  | 'REALISEE'
  | 'CONFIRMEE'
  | 'ANNULEE'
  | 'NON_HONOREE';

export type TypeDemande = 'PONCTUELLE' | 'ABONNEMENT' | 'PASSAGE_PLANIFIE';

/**
 * DemandeCollecte — racine de l'agrégat (chapitre 4 du dossier de conception).
 * Porte le créneau, la quantité estimée, le statut, le montant figé à la
 * création et la version de grille appliquée (règle n° 11). Sait si elle est
 * annulable, payable ou déjà honorée ; toute transition interdite est refusée.
 */
export class DemandeCollecte {
  constructor(
    readonly id: string,
    readonly menageId: string,
    readonly domicileId: string,
    readonly quartierId: string,
    readonly type: TypeDemande,
    private creneau: Creneau,
    readonly immediate: boolean,
    private quantiteEstimee: number,
    private montant: Montant,
    readonly grilleVersion: number,
    private statut: StatutDemande,
    private diffuseeAuxCollecteurs: boolean,
    private collecteurId: string | null,
    readonly creeLe: Date,
    private realiseeLe: Date | null,
  ) {}

  static creer(donnees: {
    id: string;
    menageId: string;
    domicileId: string;
    quartierId: string;
    type: TypeDemande;
    creneau: Creneau;
    immediate: boolean;
    quantiteEstimee: number;
    montant: Montant;
    grilleVersion: number;
    creeLe: Date;
  }): DemandeCollecte {
    return new DemandeCollecte(
      donnees.id,
      donnees.menageId,
      donnees.domicileId,
      donnees.quartierId,
      donnees.type,
      donnees.creneau,
      donnees.immediate,
      donnees.quantiteEstimee,
      donnees.montant,
      donnees.grilleVersion,
      'EN_ATTENTE',
      donnees.montant.estNul(),
      null,
      donnees.creeLe,
      null,
    );
  }

  lireStatut(): StatutDemande {
    return this.statut;
  }

  lireCreneau(): Creneau {
    return this.creneau;
  }

  lireMontant(): Montant {
    return this.montant;
  }

  lireQuantiteEstimee(): number {
    return this.quantiteEstimee;
  }

  lireCollecteurId(): string | null {
    return this.collecteurId;
  }

  lireRealiseeLe(): Date | null {
    return this.realiseeLe;
  }

  estDiffuseeAuxCollecteurs(): boolean {
    return this.diffuseeAuxCollecteurs;
  }

  estAnnulable(): boolean {
    return this.statut === 'EN_ATTENTE' || this.statut === 'AFFECTEE';
  }

  annuler(): void {
    if (!this.estAnnulable()) {
      throw new Error(`une demande ${this.statut} n’est plus annulable`);
    }
    this.statut = 'ANNULEE';
    this.diffuseeAuxCollecteurs = false;
  }

  /** Règle n° 4 : diffusion aux collecteurs — après encaissement, ou immédiatement si le quartier est en « paiement après service » ou pour un abonné. */
  diffuser(): void {
    if (this.statut === 'ANNULEE' || this.statut === 'NON_HONOREE') {
      throw new Error(`une demande ${this.statut} ne se diffuse pas`);
    }
    this.diffuseeAuxCollecteurs = true;
  }

  affecter(collecteurId: string): void {
    if (this.statut !== 'EN_ATTENTE' || !this.diffuseeAuxCollecteurs) {
      throw new Error(
        `affectation impossible : statut ${this.statut}, diffusion ${this.diffuseeAuxCollecteurs}`,
      );
    }
    this.statut = 'AFFECTEE';
    this.collecteurId = collecteurId;
  }

  demarrer(): void {
    if (this.statut !== 'AFFECTEE') {
      throw new Error(`démarrage impossible depuis ${this.statut}`);
    }
    this.statut = 'EN_COURS';
  }

  realiser(horodatage: Date): void {
    if (this.statut !== 'EN_COURS' && this.statut !== 'AFFECTEE') {
      throw new Error(`réalisation impossible depuis ${this.statut}`);
    }
    this.statut = 'REALISEE';
    this.realiseeLe = horodatage;
  }

  /** Confirmation par le ménage (UC-08) — uniquement depuis REALISEE. */
  confirmer(): void {
    if (this.statut !== 'REALISEE') {
      throw new Error(`confirmation impossible depuis ${this.statut}`);
    }
    this.statut = 'CONFIRMEE';
  }

  /** Confirmation automatique (règle n° 8). */
  confirmerAutomatiquement(): void {
    this.confirmer();
  }

  marquerNonHonoree(): void {
    if (this.statut === 'CONFIRMEE') {
      throw new Error('une demande confirmée ne devient pas non honorée');
    }
    this.statut = 'NON_HONOREE';
  }

  /** Report du créneau — uniquement avant affectation (demande « reportable »). */
  reporter(creneau: Creneau): void {
    if (this.statut !== 'EN_ATTENTE') {
      throw new Error(`report impossible depuis ${this.statut}`);
    }
    this.creneau = creneau;
  }

  ajusterQuantite(quantite: number): void {
    if (this.statut === 'CONFIRMEE' || this.statut === 'REALISEE') {
      throw new Error(`quantité non modifiable au statut ${this.statut}`);
    }
    this.quantiteEstimee = quantite;
  }
}

export type Periodicite = 'QUOTIDIENNE' | 'BIHEBDOMADAIRE' | 'HEBDOMADAIRE' | 'MENSUELLE';

/** Offre commerciale : périodicité, collectes incluses, prix. */
export class Formule {
  constructor(
    readonly id: string,
    readonly code: string,
    readonly libelle: string,
    readonly periodicite: Periodicite,
    readonly collectesIncluses: number,
    readonly prix: Montant,
  ) {}

  dureeJours(): number {
    switch (this.periodicite) {
      case 'QUOTIDIENNE':
        return 1;
      case 'BIHEBDOMADAIRE':
        return 4;
      case 'HEBDOMADAIRE':
        return 7;
      case 'MENSUELLE':
        return 30;
    }
  }
}

export type StatutAbonnement = 'EN_ATTENTE' | 'ACTIF' | 'SUSPENDU' | 'TERMINE';

/**
 * Abonnement — la base d'activité régulière. Actif seulement après
 * encaissement (règle de diffusion n° 4) ; décompte les collectes restantes
 * à chaque confirmation (règle n° 5).
 */
export class Abonnement {
  constructor(
    readonly id: string,
    readonly menageId: string,
    readonly domicileId: string,
    readonly formule: Formule,
    readonly debut: Date,
    private fin: Date,
    private statut: StatutAbonnement,
    private collectesRestantes: number,
  ) {}

  static souscrire(id: string, menageId: string, domicileId: string, formule: Formule, debut: Date): Abonnement {
    return new Abonnement(
      id,
      menageId,
      domicileId,
      formule,
      debut,
      new Date(debut.getTime() + formule.dureeJours() * 24 * 60 * 60 * 1000),
      'EN_ATTENTE',
      formule.collectesIncluses,
    );
  }

  lireStatut(): StatutAbonnement {
    return this.statut;
  }

  lireCollectesRestantes(): number {
    return this.collectesRestantes;
  }

  lireFin(): Date {
    return this.fin;
  }

  /** Activé à la confirmation du paiement (événement PAIEMENT_CONFIRME). */
  activer(): void {
    if (this.statut !== 'EN_ATTENTE') {
      throw new Error(`activation impossible depuis ${this.statut}`);
    }
    this.statut = 'ACTIF';
  }

  suspendre(): void {
    this.statut = 'SUSPENDU';
  }

  reprendre(): void {
    this.statut = 'ACTIF';
  }

  terminer(): void {
    this.statut = 'TERMINE';
  }

  /** Règle n° 5 : la collecte d'un abonné décompte les collectes restantes. */
  consommerCollecte(): void {
    if (this.statut !== 'ACTIF') {
      throw new Error(`un abonnement ${this.statut} ne décompte pas de collecte`);
    }
    if (this.collectesRestantes <= 0) {
      throw new Error('aucune collecte restante sur cet abonnement');
    }
    this.collectesRestantes -= 1;
    if (this.collectesRestantes === 0) {
      this.statut = 'TERMINE';
    }
  }

  /** Renouvellement : prolonge la période et recharge les collectes. */
  renouveler(): void {
    this.fin = new Date(Math.max(this.fin.getTime(), Date.now()) + this.formule.dureeJours() * 86_400_000);
    this.collectesRestantes += this.formule.collectesIncluses;
    this.statut = 'ACTIF';
  }
}
