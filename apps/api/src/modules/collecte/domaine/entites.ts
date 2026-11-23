import { Position } from '@ecocollecte/noyau';

export type MotifDifficulte =
  | 'USAGER_ABSENT'
  | 'DOMICILE_INACCESSIBLE'
  | 'DECHETS_NON_CONFORMES'
  | 'PANNE'
  | 'AUTRE';

/**
 * Collecte — preuve de la prestation : horodatage SAISI SUR LE TERRAIN
 * (règle n° 13), position, quantité réelle, photographie et code de
 * confirmation à six chiffres. Porte le marqueur « à vérifier » lorsque
 * l'écart au domicile dépasse le rayon admis (règle n° 6) sans être bloquée.
 */
export class Collecte {
  constructor(
    readonly id: string,
    readonly demandeId: string,
    readonly collecteurId: string,
    readonly horodatage: Date,
    readonly position: Position,
    private quantiteReelle: number,
    readonly photoRef: string | null,
    readonly codeConfirmation: string,
    private confirmee: boolean,
    private aVerifier: boolean,
    private ecartMetres: number,
  ) {}

  static enregistrer(donnees: {
    id: string;
    demandeId: string;
    collecteurId: string;
    /** Règle n° 13 : l'heure retenue est celle de la saisie sur le terrain. */
    horodatageSaisie: Date;
    position: Position;
    quantiteReelle: number;
    photoRef?: string;
    domicile: Position;
    rayonVerificationMetres: number;
    genererCode: () => string;
  }): Collecte {
    const ecartMetres = donnees.position.distanceVers(donnees.domicile);
    return new Collecte(
      donnees.id,
      donnees.demandeId,
      donnees.collecteurId,
      donnees.horodatageSaisie,
      donnees.position,
      donnees.quantiteReelle,
      donnees.photoRef ?? null,
      donnees.genererCode(),
      false,
      ecartMetres > donnees.rayonVerificationMetres,
      ecartMetres,
    );
  }

  /** Règle n° 6 : marquée « à vérifier » et remontée à l'opérateur — jamais bloquée. */
  estAVerifier(): boolean {
    return this.aVerifier;
  }

  lireEcartMetres(): number {
    return this.ecartMetres;
  }

  lireQuantiteReelle(): number {
    return this.quantiteReelle;
  }

  estConfirmee(): boolean {
    return this.confirmee;
  }

  confirmer(horodatage: Date): void {
    if (this.confirmee) {
      return; // idempotent
    }
    this.confirmee = true;
    this.horodatageConfirmation = horodatage;
  }

  /** Règle n° 7 : une collecte confirmée est irréversible au-delà de 48 h. */
  modifiableEncore(horodatage: Date, delaiIrreversibiliteHeures: number): boolean {
    if (!this.confirmee) {
      return true;
    }
    const age = horodatage.getTime() - this.horodatageConfirmation.getTime();
    return age < delaiIrreversibiliteHeures * 3_600_000;
  }

  ajusterQuantite(quantite: number): void {
    this.quantiteReelle = quantite;
  }

  versDonnees() {
    return {
      id: this.id,
      demandeId: this.demandeId,
      collecteurId: this.collecteurId,
      horodatage: this.horodatage,
      position: {
        latitude: this.position.latitude,
        longitude: this.position.longitude,
        precision: this.position.precision,
      },
      quantiteReelle: this.quantiteReelle,
      photoRef: this.photoRef,
      codeConfirmation: this.codeConfirmation,
      confirmee: this.confirmee,
      aVerifier: this.aVerifier,
      ecartMetres: this.ecartMetres,
    };
  }

  private horodatageConfirmation = new Date(0);
}

/**
 * Difficulté — issue alternative d'une demande : motif, commentaire,
 * photographie et position du constat. Modéliser l'échec comme un objet
 * (et non un statut) conserve la cause, la preuve et la position : c'est ce
 * qui alimente la cartographie des domiciles inaccessibles (règle n° 15).
 */
export class Difficulte {
  constructor(
    readonly id: string,
    readonly demandeId: string,
    readonly collecteurId: string,
    readonly motif: MotifDifficulte,
    readonly commentaire: string | null,
    readonly horodatage: Date,
    readonly position: Position | null,
    readonly photoRef: string | null,
  ) {
    Object.freeze(this);
  }

  static signaler(donnees: {
    id: string;
    demandeId: string;
    collecteurId: string;
    motif: MotifDifficulte;
    commentaire?: string;
    horodatageSaisie: Date;
    position?: Position;
    photoRef?: string;
  }): Difficulte {
    return new Difficulte(
      donnees.id,
      donnees.demandeId,
      donnees.collecteurId,
      donnees.motif,
      donnees.commentaire ?? null,
      donnees.horodatageSaisie,
      donnees.position ?? null,
      donnees.photoRef ?? null,
    );
  }
}

/** Évaluation du ménage sur une collecte confirmée (note 1 à 5). */
export class Evaluation {
  constructor(
    readonly id: string,
    readonly collecteId: string,
    readonly menageId: string,
    private note: number,
    readonly commentaire: string | null,
    readonly date: Date,
  ) {}

  static creer(donnees: {
    id: string;
    collecteId: string;
    menageId: string;
    note: number;
    commentaire?: string;
    date: Date;
  }): Evaluation {
    if (!Number.isInteger(donnees.note) || donnees.note < 1 || donnees.note > 5) {
      throw new Error('la note d’évaluation doit être un entier de 1 à 5');
    }
    return new Evaluation(
      donnees.id,
      donnees.collecteId,
      donnees.menageId,
      donnees.note,
      donnees.commentaire ?? null,
      donnees.date,
    );
  }

  lireNote(): number {
    return this.note;
  }
}
