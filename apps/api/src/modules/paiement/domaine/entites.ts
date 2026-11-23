import { Montant, Reference } from '@ecocollecte/noyau';

export type MoyenPaiement = 'MOMO' | 'ORANGE_MONEY' | 'ESPECES' | 'POINTS';

export type StatutPaiement = 'INITIE' | 'EN_COURS' | 'CONFIRME' | 'ECHOUE' | 'REMBOURSE';

/**
 * Paiement — transaction de règlement rattachée à une demande ou à un abonnement.
 * Sait se confirmer, échouer, se rembourser et produire un reçu ; toute
 * transition invalide est refusée (le statut ne se modifie jamais directement
 * en dehors de ces opérations).
 */
export class Paiement {
  constructor(
    readonly id: string,
    readonly menageId: string,
    readonly demandeId: string | null,
    readonly abonnementId: string | null,
    readonly montant: Montant,
    readonly moyen: MoyenPaiement,
    readonly reference: Reference,
    private statut: StatutPaiement,
    readonly horodatage: Date,
    private recu?: { numero: string; emisLe: Date },
  ) {}

  static initie(
    id: string,
    menageId: string,
    demandeId: string | null,
    abonnementId: string | null,
    montant: Montant,
    moyen: MoyenPaiement,
    reference: Reference,
    horodatage: Date,
  ): Paiement {
    return new Paiement(
      id,
      menageId,
      demandeId,
      abonnementId,
      montant,
      moyen,
      reference,
      'INITIE',
      horodatage,
    );
  }

  lireStatut(): StatutPaiement {
    return this.statut;
  }

  lancer(): void {
    if (this.statut !== 'INITIE') {
      throw new Error(`transition interdite : ${this.statut} vers EN_COURS`);
    }
    this.statut = 'EN_COURS';
  }

  confirmer(horodatage: Date): void {
    if (this.statut !== 'EN_COURS' && this.statut !== 'INITIE') {
      throw new Error(`transition interdite : ${this.statut} vers CONFIRME`);
    }
    this.statut = 'CONFIRME';
    this.recu = {
      numero: `REC-${this.reference.valeur}`,
      emisLe: horodatage,
    };
  }

  echouer(): void {
    if (this.statut === 'CONFIRME' || this.statut === 'REMBOURSE') {
      throw new Error(`transition interdite : ${this.statut} vers ECHOUE`);
    }
    this.statut = 'ECHOUE';
  }

  rembourser(): void {
    if (this.statut !== 'CONFIRME') {
      throw new Error(`transition interdite : ${this.statut} vers REMBOURSE`);
    }
    this.statut = 'REMBOURSE';
  }

  produireRecu(): { numero: string; emisLe: Date } | null {
    return this.recu ?? null;
  }
}

/** Tarif unitaire : quartier, type de service, prix, suppléments. */
export class Tarif {
  constructor(
    readonly quartierId: string,
    readonly typeService: 'PONCTUELLE' | 'ABONNEMENT',
    readonly prix: Montant,
    readonly supplements: Array<{ libelle: string; prix: Montant }> = [],
  ) {}

  prixTotal(avecSupplements: string[] = []): Montant {
    let total = this.prix;
    for (const code of avecSupplements) {
      const supplement = this.supplements.find((s) => s.libelle === code);
      if (supplement) {
        total = total.ajouter(supplement.prix);
      }
    }
    return total;
  }
}

/**
 * Grille tarifaire versionnée (règle n° 11) : une grille appliquée n'est
 * jamais modifiée — elle est archivée et remplacée par une nouvelle version.
 * Les demandes en cours restent régies par la version en vigueur à leur création.
 */
export class GrilleTarifaire {
  constructor(
    readonly version: number,
    readonly dateEffet: Date,
    private active: boolean,
    readonly tarifs: Tarif[],
  ) {}

  static creer(version: number, dateEffet: Date, tarifs: Tarif[], active = true): GrilleTarifaire {
    return new GrilleTarifaire(version, dateEffet, active, tarifs);
  }

  estActive(): boolean {
    return this.active;
  }

  archiver(): void {
    this.active = false;
  }

  tarifPour(quartierId: string, typeService: 'PONCTUELLE' | 'ABONNEMENT'): Tarif | null {
    return this.tarifs.find((t) => t.quartierId === quartierId && t.typeService === typeService) ?? null;
  }
}

/** Trace immuable d'une variation de points : le solde n'est JAMAIS écrit directement (règle n° 9). */
export class OperationPoints {
  constructor(
    readonly id: string,
    readonly compteId: string,
    readonly sens: 'CREDIT' | 'DEBIT',
    readonly points: number,
    readonly motif: string,
    readonly date: Date,
  ) {
    Object.freeze(this);
  }
}

/**
 * Compte de récompenses d'un ménage. Toute variation passe par la création
 * d'une OperationPoints : l'historique reste reconstituable et un débit
 * après annulation tardive reste possible (règle n° 10).
 */
export class CompteRecompense {
  constructor(
    readonly menageId: string,
    private solde: number,
    private cumulTotal: number,
  ) {}

  static ouvrir(menageId: string): CompteRecompense {
    return new CompteRecompense(menageId, 0, 0);
  }

  lireSolde(): number {
    return this.solde;
  }

  lireCumulTotal(): number {
    return this.cumulTotal;
  }

  crediter(idOperation: string, points: number, motif: string, date: Date): OperationPoints {
    if (points <= 0) {
      throw new Error('un crédit de points doit être strictement positif');
    }
    this.solde += points;
    this.cumulTotal += points;
    return new OperationPoints(idOperation, this.menageId, 'CREDIT', points, motif, date);
  }

  debiter(idOperation: string, points: number, motif: string, date: Date): OperationPoints {
    if (points <= 0) {
      throw new Error('un débit de points doit être strictement positif');
    }
    if (points > this.solde) {
      throw new Error('solde insuffisant');
    }
    this.solde -= points;
    return new OperationPoints(idOperation, this.menageId, 'DEBIT', points, motif, date);
  }
}

/** Contrepartie obtenue contre des points, avec son coût et son stock. */
export class Recompense {
  constructor(
    readonly code: string,
    readonly libelle: string,
    readonly coutPoints: number,
    readonly type: 'REMISE' | 'OBJET' | 'SERVICE',
    private stock: number,
  ) {}

  lireStock(): number {
    return this.stock;
  }

  estDisponible(): boolean {
    return this.stock > 0;
  }

  decrementerStock(): void {
    if (this.stock <= 0) {
      throw new Error('récompense épuisée');
    }
    this.stock -= 1;
  }
}
