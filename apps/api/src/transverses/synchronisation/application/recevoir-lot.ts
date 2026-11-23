/**
 * Transversale Synchronisation (T-SYN) — règles 12 et 13 :
 *  - toute écriture issue du terrain porte une clé d'idempotence fournie par
 *    le client ; un rejeu renvoie le résultat initial sans créer de doublon ;
 *  - l'heure retenue est celle de la SAISIE sur le terrain, pas celle de la
 *    transmission ;
 *  - les conflits (demande annulée entre-temps) ne sont PAS résolus
 *    silencieusement : l'opération est transmise à l'opérateur pour arbitrage
 *    et signalée au collecteur (UC-14, scénario exceptionnel).
 */

export const MEMOIRE_OPERATIONS = Symbol('MEMOIRE_OPERATIONS');
export const ARBITRAGES = Symbol('ARBITRAGES');

export type TypeOperationTerrain = 'DISPONIBILITE' | 'COLLECTE' | 'DIFFICULTE';

export interface OperationTerrain {
  cle: string;
  type: TypeOperationTerrain;
  horodatageSaisie: string;
  collecteurId?: string;
  disponible?: boolean;
  demandeId?: string;
  quantiteReelle?: number;
  position?: { latitude: number; longitude: number; precision: number };
  photoRef?: string;
  codeConfirmation?: string;
  motif?: 'USAGER_ABSENT' | 'DOMICILE_INACCESSIBLE' | 'DECHETS_NON_CONFORMES' | 'PANNE' | 'AUTRE';
  commentaire?: string;
}

export type StatutResultat = 'ACCEPTÉ' | 'DEJA_TRAITE' | 'EN_ARBITRAGE' | 'REJETE';

export interface ResultatOperation {
  cle: string;
  statut: StatutResultat;
  message?: string;
  id?: string;
}

/** Mémoire des opérations déjà traitées : la clé d'idempotence garantit le rejeu sans doublon. */
export interface MemoireOperations {
  dejaTraitee(cle: string): Promise<boolean>;
  seSouvenir(cle: string, resultat: ResultatOperation): Promise<void>;
}

/** Conflits transmis à l'opérateur pour arbitrage — jamais résolus en silence. */
export interface DepotArbitrages {
  ouvrir(arbitrage: {
    cle: string;
    demandeId: string;
    motif: string;
    horodatageSaisie: Date;
  }): Promise<void>;
  lister(): Promise<Array<{ cle: string; demandeId: string; motif: string; horodatageSaisie: Date }>>;
}

/**
 * Réception d'un lot d'opérations différées, dans l'ordre chronologique.
 * Chaque opération est traitée indépendamment : un échec n'arrête jamais le lot.
 */
export class RecevoirLotSynchronisation {
  constructor(
    private readonly memoire: MemoireOperations,
    private readonly arbitrages: DepotArbitrages,
    private readonly executants: {
      basculerDisponibilite(collecteurId: string, disponible: boolean): Promise<unknown>;
      enregistrerCollecte(collecteurId: string, donnees: {
        demandeId: string;
        quantiteReelle: number;
        horodatageSaisie: Date;
        position: { latitude: number; longitude: number; precision: number };
        photoRef?: string;
        codeConfirmation?: string;
      }): Promise<{ id: string }>;
      signalerDifficulte(collecteurId: string, donnees: {
        demandeId: string;
        motif: OperationTerrain['motif'];
        commentaire?: string;
        horodatageSaisie: Date;
        position?: { latitude: number; longitude: number; precision: number };
        photoRef?: string;
      }): Promise<{ id: string }>;
    },
  ) {}

  async executer(collecteurId: string, operations: OperationTerrain[]): Promise<ResultatOperation[]> {
    // Ordre chronologique de saisie (règle 13) : jamais l'ordre d'arrivée réseau.
    const triees = [...operations].sort((a, b) =>
      a.horodatageSaisie.localeCompare(b.horodatageSaisie),
    );
    const resultats: ResultatOperation[] = [];
    for (const operation of triees) {
      resultats.push(await this.traiter(collecteurId, operation));
    }
    return resultats;
  }

  private async traiter(collecteurId: string, operation: OperationTerrain): Promise<ResultatOperation> {
    if (await this.memoire.dejaTraitee(operation.cle)) {
      // Rejeu : résultat initial renvoyé, aucune recréation (règle 12).
      return { cle: operation.cle, statut: 'DEJA_TRAITE', message: 'Opération déjà enregistrée.' };
    }
    try {
      const resultat = await this.executerOperation(collecteurId, operation);
      await this.memoire.seSouvenir(operation.cle, resultat);
      return resultat;
    } catch (erreur) {
      const conflit = (erreur as { code?: string }).code === 'CONFLIT_DEMANDE_ANNULEE';
      if (conflit) {
        // Demande annulée pendant que le collecteur travaillait : arbitrage opérateur.
        await this.arbitrages.ouvrir({
          cle: operation.cle,
          demandeId: operation.demandeId ?? '',
          motif: (erreur as Error).message,
          horodatageSaisie: new Date(operation.horodatageSaisie),
        });
        const resultat: ResultatOperation = {
          cle: operation.cle,
          statut: 'EN_ARBITRAGE',
          message: 'La demande a été annulée : transmis à l’opérateur pour arbitrage.',
        };
        await this.memoire.seSouvenir(operation.cle, resultat);
        return resultat;
      }
      return {
        cle: operation.cle,
        statut: 'REJETE',
        message: (erreur as Error).message,
      };
    }
  }

  private async executerOperation(
    collecteurId: string,
    operation: OperationTerrain,
  ): Promise<ResultatOperation> {
    switch (operation.type) {
      case 'DISPONIBILITE': {
        await this.executants.basculerDisponibilite(collecteurId, operation.disponible ?? false);
        return { cle: operation.cle, statut: 'ACCEPTÉ' };
      }
      case 'COLLECTE': {
        const collecte = await this.executants.enregistrerCollecte(collecteurId, {
          demandeId: operation.demandeId ?? '',
          quantiteReelle: operation.quantiteReelle ?? 1,
          horodatageSaisie: new Date(operation.horodatageSaisie),
          position: operation.position ?? { latitude: 0, longitude: 0, precision: 100 },
          photoRef: operation.photoRef,
          codeConfirmation: operation.codeConfirmation,
        });
        return { cle: operation.cle, statut: 'ACCEPTÉ', id: collecte.id };
      }
      case 'DIFFICULTE': {
        const difficulte = await this.executants.signalerDifficulte(collecteurId, {
          demandeId: operation.demandeId ?? '',
          motif: operation.motif ?? 'AUTRE',
          commentaire: operation.commentaire,
          horodatageSaisie: new Date(operation.horodatageSaisie),
          position: operation.position,
          photoRef: operation.photoRef,
        });
        return { cle: operation.cle, statut: 'ACCEPTÉ', id: difficulte.id };
      }
    }
  }
}
