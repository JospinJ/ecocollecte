import { Position, Telephone } from '@ecocollecte/noyau';

/** Rôles du système — le vocabulaire du cahier d'analyse. */
export type Role = 'MENAGE' | 'COLLECTEUR' | 'OPERATEUR' | 'ADMINISTRATEUR';

export type StatutCompte = 'EN_ATTENTE' | 'ACTIF' | 'SUSPENDU';

export type PreferenceNotification = 'PUSH' | 'SMS' | 'AUCUNE';

/**
 * Utilisateur (abstraite) : porte l'identité et l'authentification communes aux
 * quatre rôles, et rien d'autre. Cette classe mère est volontairement mince :
 * les comportements métier des rôles sont disjoints, ce qui rend la
 * substitution sûre (principe de Liskov, chapitre 5 du dossier de conception).
 */
export abstract class Utilisateur {
  protected constructor(
    readonly id: string,
    protected nom: string,
    readonly telephone: Telephone,
    protected motDePasseHache: string,
    readonly role: Role,
    protected statut: StatutCompte,
    readonly creeLe: Date,
  ) {}

  lireNom(): string {
    return this.nom;
  }

  renommer(nouveauNom: string): void {
    this.nom = nouveauNom;
  }

  /** Empreinte du mot de passe — usage interne au domaine et à ses ports uniquement. */
  lireEmpreinte(): string {
    return this.motDePasseHache;
  }

  peutSeConnecter(): boolean {
    return this.statut === 'ACTIF';
  }

  activer(): void {
    this.statut = 'ACTIF';
  }

  suspendre(): void {
    this.statut = 'SUSPENDU';
  }

  lireStatut(): StatutCompte {
    return this.statut;
  }

  possedeMotDePasse(hache: string): boolean {
    return this.motDePasseHache === hache;
  }

  remplacerMotDePasse(nouveauHache: string): void {
    this.motDePasseHache = nouveauHache;
  }
  abstract versDonnees(): {
    id: string;
    nom: string;
    telephone: string;
    role: Role;
    statut: StatutCompte;
    creeLe: Date;
    champsRole: Record<string, unknown>;
  };
}

/** Ménage : demande des collectes, souscrit, confirme et détient ses préférences. */
export class Menage extends Utilisateur {
  constructor(
    id: string,
    nom: string,
    telephone: Telephone,
    motDePasseHache: string,
    statut: StatutCompte,
    creeLe: Date,
    private prefNotification: PreferenceNotification,
  ) {
    super(id, nom, telephone, motDePasseHache, 'MENAGE', statut, creeLe);
  }

  lirePreference(): PreferenceNotification {
    return this.prefNotification;
  }

  changerPreference(nouvelle: PreferenceNotification): void {
    this.prefNotification = nouvelle;
  }

  override versDonnees() {
    return {
      id: this.id,
      nom: this.nom,
      telephone: this.telephone.valeur,
      role: 'MENAGE' as const,
      statut: this.lireStatut(),
      creeLe: this.creeLe,
      champsRole: { prefNotification: this.prefNotification },
    };
  }
}

/** Collecteur : disponibilité, capacité et note terrain. */
export class Collecteur extends Utilisateur {
  constructor(
    id: string,
    nom: string,
    telephone: Telephone,
    motDePasseHache: string,
    statut: StatutCompte,
    creeLe: Date,
    private disponible: boolean,
    private capaciteJour: number,
    private noteMoyenne: number,
    private quartierId: string,
  ) {
    super(id, nom, telephone, motDePasseHache, 'COLLECTEUR', statut, creeLe);
  }

  basculerDisponibilite(valeur: boolean): void {
    this.disponible = valeur;
  }

  lireDisponibilite(): boolean {
    return this.disponible;
  }

  lireQuartier(): string {
    return this.quartierId;
  }

  enregistrerNote(note: number): void {
    const total = this.noteMoyenne;
    this.noteMoyenne = Math.round(((total * 100 + note * 100) / 100) * 100) / 100;
  }

  override versDonnees() {
    return {
      id: this.id,
      nom: this.nom,
      telephone: this.telephone.valeur,
      role: 'COLLECTEUR' as const,
      statut: this.lireStatut(),
      creeLe: this.creeLe,
      champsRole: {
        disponible: this.disponible,
        capaciteJour: this.capaciteJour,
        noteMoyenne: this.noteMoyenne,
        quartierId: this.quartierId,
      },
    };
  }
}

/** Opérateur : exploite un ou plusieurs quartiers. */
export class Operateur extends Utilisateur {
  constructor(
    id: string,
    nom: string,
    telephone: Telephone,
    motDePasseHache: string,
    statut: StatutCompte,
    creeLe: Date,
    private raisonSociale: string,
    private quartierIds: string[],
  ) {
    super(id, nom, telephone, motDePasseHache, 'OPERATEUR', statut, creeLe);
  }

  override versDonnees() {
    return {
      id: this.id,
      nom: this.nom,
      telephone: this.telephone.valeur,
      role: 'OPERATEUR' as const,
      statut: this.lireStatut(),
      creeLe: this.creeLe,
      champsRole: { raisonSociale: this.raisonSociale, quartierIds: this.quartierIds },
    };
  }
}

/** Administrateur : habilitations, paramétrage, supervision. */
export class Administrateur extends Utilisateur {
  constructor(
    id: string,
    nom: string,
    telephone: Telephone,
    motDePasseHache: string,
    statut: StatutCompte,
    creeLe: Date,
    private niveau: 'STANDARD' | 'SENIOR',
  ) {
    super(id, nom, telephone, motDePasseHache, 'ADMINISTRATEUR', statut, creeLe);
  }

  override versDonnees() {
    return {
      id: this.id,
      nom: this.nom,
      telephone: this.telephone.valeur,
      role: 'ADMINISTRATEUR' as const,
      statut: this.lireStatut(),
      creeLe: this.creeLe,
      champsRole: { niveau: this.niveau },
    };
  }
}

/** Point de remise de proximité proposé après difficultés répétées (règle n° 15). */
export interface PointRemise {
  libelle: string;
  position: Position;
}

/** Domicile d'un ménage : localisation + repère d'accès + quartier rattaché. */
export class Domicile {
  private constructor(
    readonly id: string,
    readonly menageId: string,
    readonly position: Position,
    readonly repereAcces: string,
    private quartierId: string,
    private pointRemise: PointRemise | null,
  ) {}

  static creer(
    id: string,
    menageId: string,
    position: Position,
    repereAcces: string,
    quartierId: string,
    pointRemise?: PointRemise,
  ): Domicile {
    return new Domicile(id, menageId, position, repereAcces, quartierId, pointRemise ?? null);
  }

  definirPointRemise(point: PointRemise): void {
    this.pointRemise = point;
  }

  lirePointRemise(): PointRemise | null {
    return this.pointRemise;
  }

  lireQuartierId(): string {
    return this.quartierId;
  }

  versDonnees() {
    return {
      id: this.id,
      menageId: this.menageId,
      position: {
        latitude: this.position.latitude,
        longitude: this.position.longitude,
        precision: this.position.precision,
      },
      repereAcces: this.repereAcces,
      quartierId: this.quartierId,
      pointRemise: this.pointRemise
        ? {
            libelle: this.pointRemise.libelle,
            position: {
              latitude: this.pointRemise.position.latitude,
              longitude: this.pointRemise.position.longitude,
            },
          }
        : null,
    };
  }
}
