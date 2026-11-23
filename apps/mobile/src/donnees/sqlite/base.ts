import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { eq, inArray, sql } from 'drizzle-orm';
import {
  collectes,
  demandes,
  domiciles,
  missions,
  outbox,
  parametres,
  photosEnAttente,
  sessions,
} from './schema';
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
 * Ouverture de la base SQLite locale, migration simple (CREATE TABLE IF NOT
 * EXISTS, version notée en table « parametres ») et requêtes typées Drizzle.
 * Le DDL ci-dessous est l'image exacte de schema.ts — toute colonne ajoutée
 * au schéma Drizzle doit l'être ici également.
 * ------------------------------------------------------------------------- */

const NOM_FICHIER_BASE = 'ecocollecte.db';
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

const DDL = `
CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jeton TEXT NOT NULL,
  rafraichissement TEXT NOT NULL,
  role TEXT NOT NULL,
  utilisateur_id TEXT NOT NULL,
  telephone TEXT NOT NULL,
  nom TEXT NOT NULL,
  cree_le INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS domiciles (
  id TEXT PRIMARY KEY,
  menage_id TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  precision REAL NOT NULL,
  repere_acces TEXT NOT NULL,
  quartier_id TEXT NOT NULL,
  quartier_nom TEXT NOT NULL DEFAULT '',
  point_remise_libelle TEXT,
  point_remise_latitude REAL,
  point_remise_longitude REAL
);
CREATE TABLE IF NOT EXISTS demandes (
  id TEXT PRIMARY KEY,
  menage_id TEXT NOT NULL,
  domicile_id TEXT NOT NULL,
  quartier_id TEXT NOT NULL DEFAULT '',
  quartier_nom TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'PONCTUELLE',
  statut TEXT NOT NULL,
  creneau_debut TEXT NOT NULL,
  creneau_fin TEXT NOT NULL,
  immediate INTEGER NOT NULL DEFAULT 0,
  quantite_estimee INTEGER NOT NULL,
  montant INTEGER NOT NULL DEFAULT 0,
  grille_version INTEGER NOT NULL DEFAULT 1,
  collecteur_id TEXT,
  diffusee_aux_collecteurs INTEGER NOT NULL DEFAULT 0,
  cree_le TEXT NOT NULL,
  locale_non_synchronisee INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS missions (
  demande_id TEXT PRIMARY KEY,
  menage_nom TEXT NOT NULL,
  menage_telephone TEXT NOT NULL DEFAULT '',
  domicile_latitude REAL NOT NULL,
  domicile_longitude REAL NOT NULL,
  repere_acces TEXT NOT NULL DEFAULT '',
  quartier_nom TEXT NOT NULL DEFAULT '',
  creneau_debut TEXT NOT NULL,
  creneau_fin TEXT NOT NULL,
  quantite_estimee INTEGER NOT NULL,
  statut TEXT NOT NULL,
  distance_metres REAL,
  en_arbitrage INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS collectes (
  id TEXT PRIMARY KEY,
  demande_id TEXT NOT NULL,
  collecteur_id TEXT NOT NULL,
  horodatage_saisie TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  precision REAL NOT NULL,
  quantite_reelle INTEGER NOT NULL,
  photo_ref TEXT,
  code_confirmation TEXT NOT NULL,
  confirmee INTEGER NOT NULL DEFAULT 0,
  a_verifier INTEGER NOT NULL DEFAULT 0,
  transmise INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS photos_en_attente (
  id TEXT PRIMARY KEY,
  cle_idempotence TEXT NOT NULL,
  uri_locale TEXT NOT NULL,
  largeur INTEGER NOT NULL,
  hauteur INTEGER NOT NULL,
  taille_octets INTEGER NOT NULL DEFAULT 0,
  horodatage_creation INTEGER NOT NULL,
  televersee INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cle_idempotence TEXT NOT NULL UNIQUE,
  type_operation TEXT NOT NULL,
  charge_json TEXT NOT NULL,
  horodatage_creation INTEGER NOT NULL,
  tentatives INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS parametres (
  cle TEXT PRIMARY KEY,
  valeur TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_outbox_horodatage ON outbox (horodatage_creation);
CREATE INDEX IF NOT EXISTS idx_demandes_menage ON demandes (menage_id);
`;

/** Base locale : persistance hors ligne et file d'envoi. */
export class BaseLocale {
  private constructor(
    private readonly sqlite: SQLiteDatabase,
    private readonly bd: ReturnType<typeof drizzle>,
  ) {}

  /** Ouvre la base et joue la migration simple. */
  static async ouvrir(): Promise<BaseLocale> {
    const sqlite = await openDatabaseAsync(NOM_FICHIER_BASE);
    await sqlite.execAsync(DDL);
    const bd = drizzle(sqlite);
    const base = new BaseLocale(sqlite, bd);
    await base.ecrireParametre('version_base', String(VERSION_MIGRATION));
    return base;
  }

  /* --- Sessions --------------------------------------------------------- */

  async enregistrerSession(session: SessionLocale): Promise<void> {
    await this.bd.delete(sessions).run();
    await this.bd
      .insert(sessions)
      .values({
        jeton: session.jeton,
        rafraichissement: session.rafraichissement,
        role: session.role,
        utilisateurId: session.utilisateurId,
        telephone: session.telephone,
        nom: session.nom,
        creeLe: Date.now(),
      })
      .run();
  }

  async lireSession(): Promise<SessionLocale | null> {
    const ligne = await this.bd.select().from(sessions).limit(1).get();
    if (!ligne) {
      return null;
    }
    return {
      jeton: ligne.jeton,
      rafraichissement: ligne.rafraichissement,
      role: ligne.role,
      utilisateurId: ligne.utilisateurId,
      telephone: ligne.telephone,
      nom: ligne.nom,
    };
  }

  async viderSession(): Promise<void> {
    await this.bd.delete(sessions).run();
  }

  /* --- Domiciles --------------------------------------------------------- */

  async enregistrerDomicile(ligne: LigneDomicile): Promise<void> {
    await this.bd
      .insert(domiciles)
      .values(ligne)
      .onConflictDoUpdate({ target: domiciles.id, set: ligne })
      .run();
  }

  async listerDomiciles(): Promise<LigneDomicile[]> {
    return this.bd.select().from(domiciles).all();
  }

  /* --- Demandes (miroir du DTO) ------------------------------------------ */

  async enregistrerDemande(ligne: LigneDemande): Promise<void> {
    await this.bd
      .insert(demandes)
      .values(ligne)
      .onConflictDoUpdate({ target: demandes.id, set: ligne })
      .run();
  }

  async lireDemande(id: string): Promise<LigneDemande | null> {
    return this.bd.select().from(demandes).where(eq(demandes.id, id)).get() ?? null;
  }

  async listerDemandesMenage(menageId: string): Promise<LigneDemande[]> {
    return this.bd
      .select()
      .from(demandes)
      .where(eq(demandes.menageId, menageId))
      .all();
  }

  async marquerDemandeSynchronisee(id: string, idServeur: string): Promise<void> {
    await this.bd
      .update(demandes)
      .set({ id: idServeur, localeNonSynchronisee: false })
      .where(eq(demandes.id, id))
      .run();
  }

  /* --- Missions du collecteur ------------------------------------------- */

  async enregistrerMission(ligne: LigneMission): Promise<void> {
    await this.bd
      .insert(missions)
      .values(ligne)
      .onConflictDoUpdate({ target: missions.demandeId, set: ligne })
      .run();
  }

  async listerMissions(): Promise<LigneMission[]> {
    return this.bd.select().from(missions).all();
  }

  async lireMission(demandeId: string): Promise<LigneMission | null> {
    return this.bd.select().from(missions).where(eq(missions.demandeId, demandeId)).get() ?? null;
  }

  async marquerMission(demandeId: string, statut: string): Promise<void> {
    await this.bd.update(missions).set({ statut }).where(eq(missions.demandeId, demandeId)).run();
  }

  async marquerMissionEnArbitrage(demandeId: string): Promise<void> {
    await this.bd
      .update(missions)
      .set({ enArbitrage: true })
      .where(eq(missions.demandeId, demandeId))
      .run();
  }

  /* --- Collectes saisies ------------------------------------------------ */

  async enregistrerCollecte(ligne: LigneCollecte): Promise<void> {
    await this.bd
      .insert(collectes)
      .values(ligne)
      .onConflictDoUpdate({ target: collectes.id, set: ligne })
      .run();
  }

  async listerCollectesDuJour(collecteurId: string): Promise<LigneCollecte[]> {
    const debutJour = new Date();
    debutJour.setHours(0, 0, 0, 0);
    const toutes = await this.bd
      .select()
      .from(collectes)
      .where(eq(collectes.collecteurId, collecteurId))
      .all();
    return toutes.filter((c) => new Date(c.horodatageSaisie).getTime() >= debutJour.getTime());
  }

  async marquerCollecteTransmise(id: string): Promise<void> {
    await this.bd.update(collectes).set({ transmise: true }).where(eq(collectes.id, id)).run();
  }

  /* --- Photos en attente ------------------------------------------------- */

  async enregistrerPhotoEnAttente(ligne: LignePhotoEnAttente): Promise<void> {
    await this.bd
      .insert(photosEnAttente)
      .values(ligne)
      .onConflictDoUpdate({ target: photosEnAttente.id, set: ligne })
      .run();
  }

  async listerPhotosEnAttente(): Promise<LignePhotoEnAttente[]> {
    return this.bd.select().from(photosEnAttente).all();
  }

  /* --- OUTBOX : la file d'envoi ------------------------------------------ */

  /** Ajoute une opération à rejouer (idempotente par clé). */
  async ajouterOperation(operation: NouvelleOperation): Promise<void> {
    await this.bd
      .insert(outbox)
      .values({
        cleIdempotence: operation.cleIdempotence,
        typeOperation: operation.typeOperation,
        chargeJson: operation.chargeJson,
        horodatageCreation: operation.horodatageCreation ?? Date.now(),
        tentatives: 0,
      })
      .onConflictDoNothing({ target: outbox.cleIdempotence })
      .run();
  }

  /** Toutes les opérations en attente, dans l'ordre chronologique de saisie. */
  async lireOperations(): Promise<OperationEnAttente[]> {
    const lignes: LigneOutbox[] = await this.bd
      .select()
      .from(outbox)
      .orderBy(outbox.horodatageCreation, outbox.id)
      .all();
    return lignes.map((ligne) => ({
      id: ligne.id,
      cleIdempotence: ligne.cleIdempotence,
      typeOperation: ligne.typeOperation,
      chargeJson: ligne.chargeJson,
      horodatageCreation: ligne.horodatageCreation,
      tentatives: ligne.tentatives,
    }));
  }

  async compterOperations(): Promise<number> {
    const ligne = await this.bd
      .select({ total: sql<number>`count(*)` })
      .from(outbox)
      .get();
    return Number(ligne?.total ?? 0);
  }

  /** Suppression réservée aux opérations ACCEPTÉES ou DEJA_TRAITEES (règle ferme). */
  async supprimerOperations(clees: string[]): Promise<void> {
    if (clees.length === 0) {
      return;
    }
    await this.bd.delete(outbox).where(inArray(outbox.cleIdempotence, clees)).run();
  }

  async incrementerTentatives(clees: string[]): Promise<void> {
    if (clees.length === 0) {
      return;
    }
    await this.bd
      .update(outbox)
      .set({ tentatives: sql`${outbox.tentatives} + 1` })
      .where(inArray(outbox.cleIdempotence, clees))
      .run();
  }

  /** Lecture brute d'une opération (diagnostic, tests manuels). */
  async lireOperationParCle(cle: string): Promise<LigneOutbox | null> {
    return this.bd.select().from(outbox).where(eq(outbox.cleIdempotence, cle)).get() ?? null;
  }

  /* --- Paramètres locaux -------------------------------------------------- */

  async lireParametre(cle: string): Promise<string | null> {
    const ligne = await this.bd
      .select()
      .from(parametres)
      .where(eq(parametres.cle, cle))
      .get();
    return ligne?.valeur ?? null;
  }

  async ecrireParametre(cle: string, valeur: string): Promise<void> {
    await this.bd
      .insert(parametres)
      .values({ cle, valeur })
      .onConflictDoUpdate({ target: parametres.cle, set: { valeur } })
      .run();
  }

  async supprimerParametre(cle: string): Promise<void> {
    await this.bd.delete(parametres).where(eq(parametres.cle, cle)).run();
  }

  /** Fermeture explicite (tests manuels). */
  async fermer(): Promise<void> {
    await this.sqlite.closeAsync();
  }
}
