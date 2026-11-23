import { LotSynchronisationSchema } from '@ecocollecte/contrats';
import type {
  LotSynchronisation,
  OperationHorsLigne,
  ResultatSynchronisationDTO,
} from '@ecocollecte/contrats';
import {
  decoderOperation,
  decouperEnLots,
  separerOperations,
  trierChronologiquement,
  type OperationEnAttente,
} from './sqlite/outbox';

/* ---------------------------------------------------------------------------
 * Synchronisation de la file d'envoi (outbox) — cœur du mode hors ligne.
 *
 * Principes (sections 10 et 11 du cahier des charges) :
 *  1. l'outbox est rejouée dans l'ORDRE CHRONOLOGIQUE de saisie ;
 *  2. chaque lot part vers POST /synchronisation avec un en-tête
 *     « Idempotency-Key » global : un rejeu renvoie le résultat initial ;
 *  3. un résultat DEJA_TRAITE est un SUCCÈS (l'opération est supprimée) ;
 *  4. un résultat EN_ARBITRAGE marque l'opération localement « en arbitrage »
 *     et la SIGNALE au collecteur — l'opération est conservée ;
 *  5. aucune opération n'est supprimée tant qu'elle n'est pas ACCEPTÉE
 *     ou DEJA_TRAITE (les REJETEES restent, avec leur compteur de tentatives).
 *
 * Les fonctions pures (construireLot, reduireResultats, construireCleLot,
 * calculerEmpreinte) sont testées sans réseau ni base (synchronisation.spec.ts).
 * ------------------------------------------------------------------------- */

/** Une opération prête à partir : sa clé d'idempotence et sa charge validée. */
export interface OperationAvecCle {
  cle: string;
  operation: OperationHorsLigne;
}

/** Construction d'un lot conforme au contrat LotSynchronisationSchema.
 *  Lance une erreur si la forme ne satisfait pas le schéma partagé : le
 *  mobile ne doit jamais envoyer au serveur ce que les contrats interdisent. */
export function construireLot(operations: OperationAvecCle[]): LotSynchronisation {
  const corps = {
    operations: operations.map((element) => ({ cle: element.cle, ...element.operation })),
  };
  return LotSynchronisationSchema.parse(corps);
}

/** Réduction des résultats renvoyés par POST /synchronisation. */
export interface ReductionResultats {
  /** Clés supprimables : ACCEPTÉE ou DEJA_TRAITE (succès équivalents). */
  cleesSupprimees: string[];
  /** Clés marquées « en arbitrage » — conservées et signalées au collecteur. */
  cleesEnArbitrage: string[];
  /** Clés conservées : REJETEES ou inconnues (jamais supprimées). */
  cleesConservees: string[];
  /** Messages d'arbitrage à afficher au collecteur. */
  messagesArbitrage: Array<{ cle: string; message: string }>;
}

/**
 * Réduit les résultats d'un lot :
 *  - ACCEPTÉE et DEJA_TRAITE -> suppression (le DEJA_TRAITE est un succès) ;
 *  - EN_ARBITRAGE -> conservé, marqué, signalé ;
 *  - REJETE ou statut inconnu -> conservé (règle ferme : jamais supprimé).
 */
export function reduireResultats(resultats: ResultatSynchronisationDTO[]): ReductionResultats {
  const reduction: ReductionResultats = {
    cleesSupprimees: [],
    cleesEnArbitrage: [],
    cleesConservees: [],
    messagesArbitrage: [],
  };
  for (const resultat of resultats) {
    switch (resultat.statut) {
      case 'ACCEPTÉ':
      case 'DEJA_TRAITE':
        reduction.cleesSupprimees.push(resultat.cle);
        break;
      case 'EN_ARBITRAGE':
        reduction.cleesEnArbitrage.push(resultat.cle);
        reduction.messagesArbitrage.push({
          cle: resultat.cle,
          message: resultat.message ?? "conflit transmis à l'opérateur",
        });
        break;
      default:
        reduction.cleesConservees.push(resultat.cle);
        break;
    }
  }
  return reduction;
}

/** Empreinte déterministe (djb2, 8 chiffres hexadécimaux) — sans dépendance. */
export function calculerEmpreinte(chaine: string): string {
  let empreinte = 5381;
  for (let indice = 0; indice < chaine.length; indice += 1) {
    empreinte = (empreinte * 33) ^ chaine.charCodeAt(indice);
  }
  return ((empreinte >>> 0) & 0xffffffff).toString(16).padStart(8, '0');
}

/**
 * Clé d'idempotence GLOBALE du lot : dérivée de l'ensemble des clés
 * d'opérations (triées), elle est STABLE — un rejeu du même lot porte la
 * même clé, le serveur répond alors le résultat initial sans créer de doublon.
 */
export function construireCleLot(clees: string[]): string {
  const empreinte = calculerEmpreinte([...clees].sort().join('|'));
  return `lot-${empreinte}`;
}

/* --- Ports (le service ne connaît ni expo-sqlite ni fetch) --------------- */

/** Lecture / suppression de la file d'envoi. */
export interface PortLectureOutbox {
  lireOperations(): Promise<OperationEnAttente[]>;
  supprimerOperations(clees: string[]): Promise<void>;
  incrementerTentatives(clees: string[]): Promise<void>;
}

/** Envoi des opérations vers l'API. */
export interface PortEnvoiOperations {
  /** POST /synchronisation avec l'en-tête Idempotency-Key du lot. */
  envoyerLot(lot: LotSynchronisation, cleLot: string): Promise<ResultatSynchronisationDTO[]>;
  /** Opérations hors contrat de synchronisation (ex. demande créée hors
   *  ligne par le ménage) : envoyées à leur point d'entrée propre avec leur
   *  propre clé d'idempotence. Lève une erreur en cas d'échec. */
  envoyerDemandeDirecte(cle: string, charge: unknown): Promise<void>;
}

/** Marquage local « en arbitrage » + signal au collecteur. */
export interface PortArbitrage {
  marquerEnArbitrage(cle: string, message: string): Promise<void>;
}

/** Bilan d'un passage de synchronisation (affiché par le bandeau). */
export interface BilanSynchronisation {
  envoyees: number;
  acceptees: number;
  dejaTraitees: number;
  enArbitrage: number;
  rejetees: number;
  directes: number;
  restantes: number;
  echecReseau: boolean;
  messagesArbitrage: Array<{ cle: string; message: string }>;
}

/** Service rejouant l'outbox vers l'API, dans l'ordre chronologique. */
export class ServiceSynchronisation {
  constructor(
    private readonly lecture: PortLectureOutbox,
    private readonly envoi: PortEnvoiOperations,
    private readonly arbitrage: PortArbitrage,
  ) {}

  /**
   * Envoie tout ce qui peut partir :
   *  - les opérations terrain (DISPONIBILITE, COLLECTE, DIFFICULTE) par lots
   *    de 100 maximum vers POST /synchronisation, dans l'ordre de saisie ;
   *  - les opérations hors contrat (DEMANDE hors ligne du ménage) vers leur
   *    point d'entrée propre, avec leur clé d'idempotence individuelle.
   * En cas d'échec réseau, le rejoue s'interrompt : RIEN n'est supprimé.
   */
  async envoyerTout(): Promise<BilanSynchronisation> {
    const bilan: BilanSynchronisation = {
      envoyees: 0,
      acceptees: 0,
      dejaTraitees: 0,
      enArbitrage: 0,
      rejetees: 0,
      directes: 0,
      restantes: 0,
      echecReseau: false,
      messagesArbitrage: [],
    };

    const toutes = await this.lecture.lireOperations();
    const { terrain, horsContrat, illisibles } = separerOperations(toutes);

    // Charges illisibles : jamais envoyées, jamais supprimées ; le compteur
    // de tentatives les signale à la maintenance (diagnostic local).
    if (illisibles.length > 0) {
      await this.lecture.incrementerTentatives(illisibles.map((operation) => operation.cleIdempotence));
    }

    // 1. Opérations terrain, par lots chronologiques.
    for (const lotBrut of decouperEnLots(trierChronologiquement(terrain))) {
      const operations: OperationAvecCle[] = [];
      for (const ligne of lotBrut) {
        const decodee = decoderOperation(ligne);
        if (decodee) {
          operations.push({ cle: ligne.cleIdempotence, operation: decodee });
        }
      }
      if (operations.length === 0) {
        continue;
      }
      const lot = construireLot(operations);
      const cleLot = construireCleLot(operations.map((element) => element.cle));
      let resultats: ResultatSynchronisationDTO[];
      try {
        resultats = await this.envoi.envoyerLot(lot, cleLot);
      } catch {
        // Échec réseau : interruption immédiate, aucune suppression.
        bilan.echecReseau = true;
        break;
      }
      bilan.envoyees += operations.length;

      const reduction = reduireResultats(resultats);
      await this.lecture.supprimerOperations(reduction.cleesSupprimees);
      bilan.acceptees += reduction.cleesSupprimees.filter((c) =>
        resultats.some((r) => r.cle === c && r.statut === 'ACCEPTÉ'),
      ).length;
      bilan.dejaTraitees += reduction.cleesSupprimees.filter((c) =>
        resultats.some((r) => r.cle === c && r.statut === 'DEJA_TRAITE'),
      ).length;

      for (const message of reduction.messagesArbitrage) {
        await this.arbitrage.marquerEnArbitrage(message.cle, message.message);
        bilan.messagesArbitrage.push(message);
      }
      bilan.enArbitrage += reduction.cleesEnArbitrage.length;

      // Clés envoyées mais ni acceptées ni déjà traitées : conservées,
      // compteur de tentatives incrémenté (jamais supprimées).
      const cleesSupprimees = new Set(reduction.cleesSupprimees);
      const cleesArbitrage = new Set(reduction.cleesEnArbitrage);
      const conservees = operations
        .map((element) => element.cle)
        .filter((cle) => !cleesSupprimees.has(cle) && !cleesArbitrage.has(cle));
      await this.lecture.incrementerTentatives(conservees);
      bilan.rejetees += conservees.length;
    }

    // 2. Opérations hors contrat (demandes créées hors ligne par le ménage) :
    //    envoi direct, dans l'ordre chronologique, avec leur clé propre.
    for (const operation of trierChronologiquement(horsContrat)) {
      try {
        const charge = JSON.parse(operation.chargeJson) as unknown;
        await this.envoi.envoyerDemandeDirecte(operation.cleIdempotence, charge);
        await this.lecture.supprimerOperations([operation.cleIdempotence]);
        bilan.directes += 1;
      } catch {
        await this.lecture.incrementerTentatives([operation.cleIdempotence]);
      }
    }

    bilan.restantes = (await this.lecture.lireOperations()).length;
    return bilan;
  }
}
