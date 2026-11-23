/**
 * Quartier — entité du module Administration (M-ADM) : zone géographique
 * délimitée, état d'ouverture au service, paramètre « paiement après service ».
 * Unité de planification et de tarification.
 */
export class Quartier {
  constructor(
    readonly id: string,
    private nom: string,
    readonly limites: { type: 'Polygon'; coordinates: number[][][] },
    private ouvertAuService: boolean,
    private paiementApresService: boolean,
    readonly operateurId: string | null,
  ) {}

  static creer(
    id: string,
    nom: string,
    limites: { type: 'Polygon'; coordinates: number[][][] },
  ): Quartier {
    return new Quartier(id, nom, limites, false, false, null);
  }

  lireNom(): string {
    return this.nom;
  }

  estOuvertAuService(): boolean {
    return this.ouvertAuService;
  }

  estEnPaiementApresService(): boolean {
    return this.paiementApresService;
  }

  renommer(nom: string): void {
    this.nom = nom;
  }

  /** UC-22 : ouverture au service — décision sensible, journalisée. */
  ouvrir(): void {
    this.ouvertAuService = true;
  }

  fermer(): void {
    this.ouvertAuService = false;
  }

  basculerPaiementApresService(valeur: boolean): void {
    this.paiementApresService = valeur;
  }

  attribuerOperateur(operateurId: string): void {
    (this as { operateurId: string | null }).operateurId = operateurId;
  }

  versDonnees() {
    return {
      id: this.id,
      nom: this.nom,
      limites: this.limites,
      ouvertAuService: this.ouvertAuService,
      paiementApresService: this.paiementApresService,
      operateurId: this.operateurId,
    };
  }
}
