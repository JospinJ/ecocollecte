import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/* ---------------------------------------------------------------------------
 * Schéma Drizzle de la base locale SQLite.
 * Miroirs des DTO de @ecocollecte/contrats (demandes, missions, collectes)
 * + la table « outbox », cœur du mode hors ligne (section 11 du cahier des
 * charges) + sessions et parametres (cache des géocodages, marquage
 * d'arbitrage, version de migration).
 * Les définitions DDL brutes (migration) vivent dans base.ts et doivent
 * rester alignées avec ce fichier.
 * ------------------------------------------------------------------------- */

/** Session ouverte : la seule ligne courante (id = 1). */
export const sessions = sqliteTable('sessions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  jeton: text('jeton').notNull(),
  rafraichissement: text('rafraichissement').notNull(),
  role: text('role').notNull(),
  utilisateurId: text('utilisateur_id').notNull(),
  telephone: text('telephone').notNull(),
  nom: text('nom').notNull(),
  creeLe: integer('cree_le').notNull(),
});

/** Miroir local des domiciles du ménage. */
export const domiciles = sqliteTable('domiciles', {
  id: text('id').primaryKey(),
  menageId: text('menage_id').notNull(),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  precision: real('precision').notNull(),
  repereAcces: text('repere_acces').notNull(),
  quartierId: text('quartier_id').notNull(),
  quartierNom: text('quartier_nom').notNull().default(''),
  pointRemiseLibelle: text('point_remise_libelle'),
  pointRemiseLatitude: real('point_remise_latitude'),
  pointRemiseLongitude: real('point_remise_longitude'),
});

/** Miroir du DTO DemandeDTO — sert d'affichage optimiste hors ligne. */
export const demandes = sqliteTable('demandes', {
  id: text('id').primaryKey(),
  menageId: text('menage_id').notNull(),
  domicileId: text('domicile_id').notNull(),
  quartierId: text('quartier_id').notNull().default(''),
  quartierNom: text('quartier_nom').notNull().default(''),
  type: text('type').notNull().default('PONCTUELLE'),
  statut: text('statut').notNull(),
  creneauDebut: text('creneau_debut').notNull(),
  creneauFin: text('creneau_fin').notNull(),
  immediate: integer('immediate', { mode: 'boolean' }).notNull().default(false),
  quantiteEstimee: integer('quantite_estimee').notNull(),
  montant: integer('montant').notNull().default(0),
  grilleVersion: integer('grille_version').notNull().default(1),
  collecteurId: text('collecteur_id'),
  diffuseeAuxCollecteurs: integer('diffusee_aux_collecteurs', { mode: 'boolean' }).notNull().default(false),
  creeLe: text('cree_le').notNull(),
  /** Vrai lorsque la ligne locale n'a pas encore été admise par le serveur. */
  localeNonSynchronisee: integer('locale_non_synchronisee', { mode: 'boolean' }).notNull().default(true),
});

/** Miroir des missions du collecteur (dernier état connu, reluable hors ligne). */
export const missions = sqliteTable('missions', {
  demandeId: text('demande_id').primaryKey(),
  menageNom: text('menage_nom').notNull(),
  menageTelephone: text('menage_telephone').notNull().default(''),
  domicileLatitude: real('domicile_latitude').notNull(),
  domicileLongitude: real('domicile_longitude').notNull(),
  repereAcces: text('repere_acces').notNull().default(''),
  quartierNom: text('quartier_nom').notNull().default(''),
  creneauDebut: text('creneau_debut').notNull(),
  creneauFin: text('creneau_fin').notNull(),
  quantiteEstimee: integer('quantite_estimee').notNull(),
  statut: text('statut').notNull(),
  distanceMetres: real('distance_metres'),
  /** Marqueur local « en arbitrage » quand le serveur renvoie EN_ARBITRAGE. */
  enArbitrage: integer('en_arbitrage', { mode: 'boolean' }).notNull().default(false),
});

/** Collectes saisies sur le terrain (avec preuves), synchronisées plus tard. */
export const collectes = sqliteTable('collectes', {
  id: text('id').primaryKey(),
  demandeId: text('demande_id').notNull(),
  collecteurId: text('collecteur_id').notNull(),
  horodatageSaisie: text('horodatage_saisie').notNull(),
  latitude: real('latitude').notNull(),
  longitude: real('longitude').notNull(),
  precision: real('precision').notNull(),
  quantiteReelle: integer('quantite_reelle').notNull(),
  photoRef: text('photo_ref'),
  codeConfirmation: text('code_confirmation').notNull(),
  confirmee: integer('confirmee', { mode: 'boolean' }).notNull().default(false),
  aVerifier: integer('a_verifier', { mode: 'boolean' }).notNull().default(false),
  transmise: integer('transmise', { mode: 'boolean' }).notNull().default(false),
});

/** Photos compressées en attente de téléversement (largeur max 1280 px, qualité 0,6). */
export const photosEnAttente = sqliteTable('photos_en_attente', {
  id: text('id').primaryKey(),
  cleIdempotence: text('cle_idempotence').notNull(),
  uriLocale: text('uri_locale').notNull(),
  largeur: integer('largeur').notNull(),
  hauteur: integer('hauteur').notNull(),
  tailleOctets: integer('taille_octets').notNull().default(0),
  horodatageCreation: integer('horodatage_creation').notNull(),
  televersee: integer('televersee', { mode: 'boolean' }).notNull().default(false),
});

/**
 * OUTBOX — la file d'envoi. Toute écriture née du terrain y est inscrite
 * en même temps que la base métier locale, avec sa clé d'idempotence
 * (règle n° 12) ; elle n'est supprimée qu'après ACCEPTÉ ou DEJA_TRAITE.
 */
export const outbox = sqliteTable('outbox', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  cleIdempotence: text('cle_idempotence').notNull().unique(),
  typeOperation: text('type_operation').notNull(),
  chargeJson: text('charge_json').notNull(),
  horodatageCreation: integer('horodatage_creation').notNull(),
  tentatives: integer('tentatives').notNull().default(0),
});

/** Paramètres locaux (clé/valeur) : version de migration, cache des géocodages inverses, marquage d'arbitrage. */
export const parametres = sqliteTable('parametres', {
  cle: text('cle').primaryKey(),
  valeur: text('valeur').notNull(),
});

/** Types inférés de Drizzle — réutilisés par la base et les cas d'utilisation. */
export type LigneSession = typeof sessions.$inferSelect;
export type LigneDomicile = typeof domiciles.$inferSelect;
export type LigneDemande = typeof demandes.$inferSelect;
export type LigneMission = typeof missions.$inferSelect;
export type LigneCollecte = typeof collectes.$inferSelect;
export type LignePhotoEnAttente = typeof photosEnAttente.$inferSelect;
export type LigneOutbox = typeof outbox.$inferSelect;
export type LigneParametre = typeof parametres.$inferSelect;
