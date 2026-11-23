import { OperationHorsLigneSchema } from '@ecocollecte/contrats';
import type { OperationHorsLigne } from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * Logique PURE de la file d'envoi (outbox) — aucune dépendance Expo :
 * ces fonctions sont testées directement par Jest (outbox.spec.ts).
 * La persistance réelle (expo-sqlite) vit dans base.ts ; elle ne fait
 * qu'appeler ces fonctions pour trier, découper et valider.
 * ------------------------------------------------------------------------- */

/** Taille maximale d'un lot d'opérations imposée par le contrat /synchronisation. */
export const TAILLE_LOT_MAXIMALE = 100;

/** Types d'opération acceptés par POST /synchronisation (contrat missions.ts). */
export const TYPES_OPERATION_TERRAIN = ['DISPONIBILITE', 'COLLECTE', 'DIFFICULTE'] as const;

/** Ligne de la table « outbox » telle que lue en base locale. */
export interface OperationEnAttente {
  id: number;
  cleIdempotence: string;
  typeOperation: string;
  chargeJson: string;
  horodatageCreation: number;
  tentatives: number;
}

/** Ligne à écrire dans la table « outbox ». */
export interface NouvelleOperation {
  cleIdempotence: string;
  typeOperation: string;
  chargeJson: string;
  horodatageCreation?: number;
}

/** L'opération relève du lot de synchronisation du collecteur (POST /synchronisation). */
export function estOperationTerrain(typeOperation: string): boolean {
  return (TYPES_OPERATION_TERRAIN as readonly string[]).includes(typeOperation);
}

/**
 * Tri chronologique strict : la file se rejoue dans l'ordre de saisie
 * (règle d'idempotence + horodatage de la saisie, jamais celui de l'envoi).
 */
export function trierChronologiquement(operations: OperationEnAttente[]): OperationEnAttente[] {
  return [...operations].sort((a, b) => {
    if (a.horodatageCreation !== b.horodatageCreation) {
      return a.horodatageCreation - b.horodatageCreation;
    }
    return a.id - b.id;
  });
}

/**
 * Déduplication par clé d'idempotence : un même « Idempotency-Key » ne doit
 * partir qu'une fois. En cas de doublon, la plus ancienne occurrence est gardée.
 */
export function dedupliquerParCle(operations: OperationEnAttente[]): OperationEnAttente[] {
  const vues = new Set<string>();
  const conservees: OperationEnAttente[] = [];
  for (const operation of trierChronologiquement(operations)) {
    if (vues.has(operation.cleIdempotence)) {
      continue;
    }
    vues.add(operation.cleIdempotence);
    conservees.push(operation);
  }
  return conservees;
}

/**
 * Découpage en lots respectant le plafond du contrat (1 à 100 opérations).
 * L'ordre chronologique est préservé entre les lots.
 */
export function decouperEnLots(
  operations: OperationEnAttente[],
  tailleMaximale: number = TAILLE_LOT_MAXIMALE,
): OperationEnAttente[][] {
  const taille = Math.max(1, Math.floor(tailleMaximale));
  const lots: OperationEnAttente[][] = [];
  for (let indice = 0; indice < operations.length; indice += taille) {
    lots.push(operations.slice(indice, indice + taille));
  }
  return lots;
}

/**
 * Décode la charge JSON d'une opération et la valide contre le schéma partagé
 * OperationHorsLigne. Une charge illisible ou invalide est écartée du lot
 * (elle n'est jamais effacée pour autant : voir ServiceSynchronisation).
 */
export function decoderOperation(operation: OperationEnAttente): OperationHorsLigne | null {
  try {
    const charge = JSON.parse(operation.chargeJson) as unknown;
    const validee = OperationHorsLigneSchema.safeParse(charge);
    return validee.success ? (validee.data as OperationHorsLigne) : null;
  } catch {
    return null;
  }
}

/**
 * Clé d'idempotence d'une écriture issue du terrain (règle n° 12).
 * Format « prefixe-horodatage-sequence », de 8 à 64 caractères (contrat).
 * Déterministe : la même saisie produit toujours la même clé.
 */
export function construireCleIdempotence(prefixe: string, horodatage: number, sequence: number): string {
  const propre = prefixe.replace(/[^a-z]/gi, '').toLowerCase().slice(0, 3) || 'op';
  return `${propre}-${Math.floor(horodatage)}-${String(Math.max(0, sequence)).padStart(4, '0')}`;
}

/** Incrémente le compteur de tentatives (copie immuable — l'original reste en base). */
export function incrementerTentatives(operations: OperationEnAttente[]): OperationEnAttente[] {
  return operations.map((operation) => ({ ...operation, tentatives: operation.tentatives + 1 }));
}

/**
 * Extrait du lot brut les opérations exploitables : tri chronologique,
 * déduplication, puis répartition en trois files :
 *  - « terrain » : types du contrat POST /synchronisation (DISPONIBILITE,
 *    COLLECTE, DIFFICULTE) dont la charge est valide — elles partent par lot ;
 *  - « horsContrat » : types HORS du contrat de synchronisation (ex. DEMANDE
 *    créée hors ligne par le ménage) — elles partent par leur point d'entrée
 *    propre, avec leur clé d'idempotence individuelle ;
 *  - « illisibles » : charges corrompues ou invalides — jamais envoyées,
 *    jamais supprimées (le compteur de tentatives signale la maintenance).
 */
export function separerOperations(operations: OperationEnAttente[]): {
  terrain: OperationEnAttente[];
  horsContrat: OperationEnAttente[];
  illisibles: OperationEnAttente[];
} {
  const uniques = dedupliquerParCle(operations);
  const terrain: OperationEnAttente[] = [];
  const horsContrat: OperationEnAttente[] = [];
  const illisibles: OperationEnAttente[] = [];
  for (const operation of trierChronologiquement(uniques)) {
    if (!estOperationTerrain(operation.typeOperation)) {
      horsContrat.push(operation);
      continue;
    }
    if (decoderOperation(operation)) {
      terrain.push(operation);
    } else {
      illisibles.push(operation);
    }
  }
  return { terrain, horsContrat, illisibles };
}

/** Compte les opérations encore en attente après une réduction (utilisé par le bandeau). */
export function compterEnAttente(operations: OperationEnAttente[]): number {
  return operations.length;
}
