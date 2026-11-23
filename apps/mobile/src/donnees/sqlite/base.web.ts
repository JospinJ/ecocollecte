import type {
  LigneCollecte,
  LigneDemande,
  LigneDomicile,
  LigneMission,
  LigneOutbox,
  LignePhotoEnAttente,
} from './schema';
import type { NouvelleOperation, OperationEnAttente } from './outbox';

/* ---------------------------------------------------------------------------
 * Variante web de la base locale (Expo web) : expo-sqlite (SDK 52) n'a pas
 * de module web. Même interface publique que base.ts ; chaque table est un
 * tableau JSON conservé dans localStorage, ce qui garde la session et la
 * file d'envoi (outbox) d'un rechargement de page à l'autre.
 * ------------------------------------------------------------------------- */

const PREFIXE = 'ecocollecte.db.';
const VERSION_MIGRATION = 1;

/** Session conservée localement (une seule ligne). */
export interface SessionLocale {
  jeton: string;
  rafraichissement: string;
  role: string;
  utilisateurId: string;
  telephone: string;
  nom: string;
}

interface Tables {
  sessions: SessionLocale[];
  domiciles: LigneDomicile[];
  demandes: LigneDemande[];
  missions: LigneMission[];
  collectes: LigneCollecte[];
  photosEnAttente: LignePhotoEnAttente[];
  outbox: LigneOutbox[];
  parametres: Array<{ cle: string; valeur: string }>;
}

function lire<T extends keyof Tables>(table: T): Tables[T] {
  try {
    const brut = globalThis.localStorage?.getItem(PREFIXE + table);
    return brut ? (JSON.parse(brut) as Tables[T]) : ([] as unknown as Tables[T]);
  } catch {
    return [] as unknown as Tables[T];
  }
}

function ecrire<T extends keyof Tables>(table: T, lignes: Tables[T]): void {
  try {
    globalThis.localStorage?.setItem(PREFIXE + table, JSON.stringify(lignes));
  } catch {
    // Stockage indisponible (navigation privée) : la session reste en mémoire vive.
  }
}

/** Insertion ou remplacement selon la clé fournie (équivalent onConflictDoUpdate). */
function remplacer<T extends keyof Tables>(
  table: T,
  ligne: Tables[T][number],
  cle: (l: Tables[T][number]) => unknown,
): void {
  const lignes = lire(table) as Array<Tables[T][number]>;
  const index = lignes.findIndex((l) => cle(l) === cle(ligne));
  if (index >= 0) {
    lignes[index] = { ...lignes[index], ...ligne };
  } else {
    lignes.push(ligne);
  }
  ecrire(table, lignes as Tables[T]);
}

/** Base locale : persistance hors ligne et file d'envoi. */
export class BaseLocale {
  private constructor() {}

  static async ouvrir(): Promise<BaseLocale> {
    const base = new BaseLocale();
    await base.ecrireParametre('version_base', String(VERSION_MIGRATION));
    return base;
  }

  /* --- Sessions --------------------------------------------------------- */

  async enregistrerSession(session: SessionLocale): Promise<void> {
    ecrire('sessions', [session]);
  }

  async lireSession(): Promise<SessionLocale | null> {
    return lire('sessions')[0] ?? null;
  }

  async viderSession(): Promise<void> {
    ecrire('sessions', []);
  }

  /* --- Domiciles --------------------------------------------------------- */

  async enregistrerDomicile(ligne: LigneDomicile): Promise<void> {
    remplacer('domiciles', ligne, (l) => l.id);
  }

  async listerDomiciles(): Promise<LigneDomicile[]> {
    return lire('domiciles');
  }

  /* --- Demandes (miroir du DTO) ------------------------------------------ */

  async enregistrerDemande(ligne: LigneDemande): Promise<void> {
    remplacer('demandes', ligne, (l) => l.id);
  }

  async lireDemande(id: string): Promise<LigneDemande | null> {
    return lire('demandes').find((l) => l.id === id) ?? null;
  }

  async listerDemandesMenage(menageId: string): Promise<LigneDemande[]> {
    return lire('demandes').filter((l) => l.menageId === menageId);
  }

  async marquerDemandeSynchronisee(id: string, idServeur: string): Promise<void> {
    ecrire(
      'demandes',
      lire('demandes').map((l) => (l.id === id ? { ...l, id: idServeur, localeNonSynchronisee: false } : l)),
    );
  }

  /* --- Missions du collecteur ------------------------------------------- */

  async enregistrerMission(ligne: LigneMission): Promise<void> {
    remplacer('missions', ligne, (l) => l.demandeId);
  }

  async listerMissions(): Promise<LigneMission[]> {
    return lire('missions');
  }

  async lireMission(demandeId: string): Promise<LigneMission | null> {
    return lire('missions').find((l) => l.demandeId === demandeId) ?? null;
  }

  async marquerMission(demandeId: string, statut: string): Promise<void> {
    ecrire('missions', lire('missions').map((l) => (l.demandeId === demandeId ? { ...l, statut } : l)));
  }

  async marquerMissionEnArbitrage(demandeId: string): Promise<void> {
    ecrire(
      'missions',
      lire('missions').map((l) => (l.demandeId === demandeId ? { ...l, enArbitrage: true } : l)),
    );
  }

  /* --- Collectes saisies ------------------------------------------------ */

  async enregistrerCollecte(ligne: LigneCollecte): Promise<void> {
    remplacer('collectes', ligne, (l) => l.id);
  }

  async listerCollectesDuJour(collecteurId: string): Promise<LigneCollecte[]> {
    const debutJour = new Date();
    debutJour.setHours(0, 0, 0, 0);
    return lire('collectes').filter(
      (c) =>
        c.collecteurId === collecteurId && new Date(c.horodatageSaisie).getTime() >= debutJour.getTime(),
    );
  }

  async marquerCollecteTransmise(id: string): Promise<void> {
    ecrire('collectes', lire('collectes').map((l) => (l.id === id ? { ...l, transmise: true } : l)));
  }

  /* --- Photos en attente ------------------------------------------------- */

  async enregistrerPhotoEnAttente(ligne: LignePhotoEnAttente): Promise<void> {
    remplacer('photosEnAttente', ligne, (l) => l.id);
  }

  async listerPhotosEnAttente(): Promise<LignePhotoEnAttente[]> {
    return lire('photosEnAttente');
  }

  /* --- OUTBOX : la file d'envoi ------------------------------------------ */

  /** Ajoute une opération à rejouer (idempotente par clé). */
  async ajouterOperation(operation: NouvelleOperation): Promise<void> {
    const lignes = lire('outbox');
    if (lignes.some((l) => l.cleIdempotence === operation.cleIdempotence)) {
      return;
    }
    const id = lignes.reduce((max, l) => Math.max(max, l.id), 0) + 1;
    lignes.push({
      id,
      cleIdempotence: operation.cleIdempotence,
      typeOperation: operation.typeOperation,
      chargeJson: operation.chargeJson,
      horodatageCreation: operation.horodatageCreation ?? Date.now(),
      tentatives: 0,
    });
    ecrire('outbox', lignes);
  }

  /** Toutes les opérations en attente, dans l'ordre chronologique de saisie. */
  async lireOperations(): Promise<OperationEnAttente[]> {
    return [...lire('outbox')]
      .sort((a, b) => a.horodatageCreation - b.horodatageCreation || a.id - b.id)
      .map((ligne) => ({
        id: ligne.id,
        cleIdempotence: ligne.cleIdempotence,
        typeOperation: ligne.typeOperation,
        chargeJson: ligne.chargeJson,
        horodatageCreation: ligne.horodatageCreation,
        tentatives: ligne.tentatives,
      }));
  }

  async compterOperations(): Promise<number> {
    return lire('outbox').length;
  }

  /** Suppression réservée aux opérations ACCEPTÉES ou DEJA_TRAITEES (règle ferme). */
  async supprimerOperations(clees: string[]): Promise<void> {
    if (clees.length === 0) {
      return;
    }
    ecrire('outbox', lire('outbox').filter((l) => !clees.includes(l.cleIdempotence)));
  }

  async incrementerTentatives(clees: string[]): Promise<void> {
    if (clees.length === 0) {
      return;
    }
    ecrire(
      'outbox',
      lire('outbox').map((l) => (clees.includes(l.cleIdempotence) ? { ...l, tentatives: l.tentatives + 1 } : l)),
    );
  }

  /** Lecture brute d'une opération (diagnostic, tests manuels). */
  async lireOperationParCle(cle: string): Promise<LigneOutbox | null> {
    return lire('outbox').find((l) => l.cleIdempotence === cle) ?? null;
  }

  /* --- Paramètres locaux -------------------------------------------------- */

  async lireParametre(cle: string): Promise<string | null> {
    return lire('parametres').find((l) => l.cle === cle)?.valeur ?? null;
  }

  async ecrireParametre(cle: string, valeur: string): Promise<void> {
    remplacer('parametres', { cle, valeur }, (l) => l.cle);
  }

  async supprimerParametre(cle: string): Promise<void> {
    ecrire('parametres', lire('parametres').filter((l) => l.cle !== cle));
  }

  /** Fermeture explicite : rien à libérer sur le web. */
  async fermer(): Promise<void> {}
}
