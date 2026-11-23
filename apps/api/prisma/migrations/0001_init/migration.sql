-- Migration initiale — EcoCollecte (PostgreSQL 16).
-- Extension PostGIS : activée par le conteneur (image postgis/postgis) ;
-- les calculs d'appartenance sont doublés côté domaine (géométrie plane).

CREATE EXTENSION IF NOT EXISTS "postgis";

CREATE TABLE IF NOT EXISTS "Utilisateur" (
  "id" TEXT PRIMARY KEY,
  "nom" TEXT NOT NULL,
  "telephone" TEXT NOT NULL UNIQUE,
  "motDePasseHache" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "statut" TEXT NOT NULL DEFAULT 'EN_ATTENTE',
  "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "prefNotification" TEXT NOT NULL DEFAULT 'SMS',
  "disponible" BOOLEAN NOT NULL DEFAULT false,
  "capaciteJour" INTEGER NOT NULL DEFAULT 8,
  "noteMoyenne" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "quartierId" TEXT,
  "raisonSociale" TEXT,
  "quartierIds" JSONB,
  "niveau" TEXT
);

CREATE TABLE IF NOT EXISTS "Quartier" (
  "id" TEXT PRIMARY KEY,
  "nom" TEXT NOT NULL,
  "limites" JSONB NOT NULL,
  "ouvertAuService" BOOLEAN NOT NULL DEFAULT false,
  "paiementApresService" BOOLEAN NOT NULL DEFAULT false,
  "operateurId" TEXT
);

CREATE TABLE IF NOT EXISTS "Domicile" (
  "id" TEXT PRIMARY KEY,
  "menageId" TEXT NOT NULL,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "precision" DOUBLE PRECISION NOT NULL,
  "repereAcces" TEXT NOT NULL,
  "quartierId" TEXT NOT NULL,
  "pointRemise" JSONB
);

CREATE TABLE IF NOT EXISTS "Demande" (
  "id" TEXT PRIMARY KEY,
  "menageId" TEXT NOT NULL,
  "domicileId" TEXT NOT NULL,
  "quartierId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "creneauDebut" TIMESTAMP(3) NOT NULL,
  "creneauFin" TIMESTAMP(3) NOT NULL,
  "immediate" BOOLEAN NOT NULL DEFAULT false,
  "quantiteEstimee" INTEGER NOT NULL,
  "montant" INTEGER NOT NULL DEFAULT 0,
  "grilleVersion" INTEGER NOT NULL DEFAULT 0,
  "statut" TEXT NOT NULL DEFAULT 'EN_ATTENTE',
  "diffusee" BOOLEAN NOT NULL DEFAULT false,
  "collecteurId" TEXT,
  "creeLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "realiseeLe" TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS "Formule" (
  "id" TEXT PRIMARY KEY,
  "code" TEXT NOT NULL UNIQUE,
  "libelle" TEXT NOT NULL,
  "periodicite" TEXT NOT NULL,
  "collectesIncluses" INTEGER NOT NULL,
  "prix" INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS "Abonnement" (
  "id" TEXT PRIMARY KEY,
  "menageId" TEXT NOT NULL,
  "domicileId" TEXT NOT NULL,
  "formule" JSONB NOT NULL,
  "debut" TIMESTAMP(3) NOT NULL,
  "fin" TIMESTAMP(3) NOT NULL,
  "statut" TEXT NOT NULL DEFAULT 'EN_ATTENTE',
  "collectesRestantes" INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS "Paiement" (
  "id" TEXT PRIMARY KEY,
  "menageId" TEXT NOT NULL,
  "demandeId" TEXT,
  "abonnementId" TEXT,
  "montant" INTEGER NOT NULL,
  "moyen" TEXT NOT NULL,
  "reference" TEXT NOT NULL UNIQUE,
  "statut" TEXT NOT NULL DEFAULT 'INITIE',
  "horodatage" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "recu" JSONB
);

CREATE TABLE IF NOT EXISTS "GrilleTarifaire" (
  "version" INTEGER PRIMARY KEY,
  "dateEffet" TIMESTAMP(3) NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "tarifs" JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS "CompteRecompense" (
  "menageId" TEXT PRIMARY KEY,
  "solde" INTEGER NOT NULL DEFAULT 0,
  "cumulTotal" INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS "OperationPoints" (
  "id" TEXT PRIMARY KEY,
  "compteId" TEXT NOT NULL,
  "sens" TEXT NOT NULL,
  "points" INTEGER NOT NULL,
  "motif" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Recompense" (
  "code" TEXT PRIMARY KEY,
  "libelle" TEXT NOT NULL,
  "coutPoints" INTEGER NOT NULL,
  "type" TEXT NOT NULL,
  "stock" INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS "Collecte" (
  "id" TEXT PRIMARY KEY,
  "demandeId" TEXT NOT NULL UNIQUE,
  "collecteurId" TEXT NOT NULL,
  "horodatage" TIMESTAMP(3) NOT NULL,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "precision" DOUBLE PRECISION NOT NULL,
  "quantiteReelle" INTEGER NOT NULL,
  "photoRef" TEXT,
  "codeConfirmation" TEXT NOT NULL,
  "confirmee" BOOLEAN NOT NULL DEFAULT false,
  "aVerifier" BOOLEAN NOT NULL DEFAULT false,
  "ecartMetres" INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS "Difficulte" (
  "id" TEXT PRIMARY KEY,
  "demandeId" TEXT NOT NULL,
  "collecteurId" TEXT NOT NULL,
  "motif" TEXT NOT NULL,
  "commentaire" TEXT,
  "horodatage" TIMESTAMP(3) NOT NULL,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "photoRef" TEXT
);

CREATE TABLE IF NOT EXISTS "Evaluation" (
  "id" TEXT PRIMARY KEY,
  "collecteId" TEXT NOT NULL,
  "menageId" TEXT NOT NULL,
  "note" INTEGER NOT NULL,
  "commentaire" TEXT,
  "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Passage" (
  "id" TEXT PRIMARY KEY,
  "quartierId" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "plage" TEXT NOT NULL,
  "statut" TEXT NOT NULL DEFAULT 'PLANIFIE',
  "collecteurIds" JSONB NOT NULL,
  "arrets" JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS "InscriptionPassage" (
  "menageId" TEXT NOT NULL,
  "passageId" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("menageId", "passageId")
);

CREATE TABLE IF NOT EXISTS "ZoneDemandee" (
  "id" TEXT PRIMARY KEY,
  "latitude" DOUBLE PRECISION,
  "longitude" DOUBLE PRECISION,
  "quartierId" TEXT,
  "horodatage" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "traitee" BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS "JournalAudit" (
  "id" TEXT PRIMARY KEY,
  "acteurId" TEXT NOT NULL,
  "acteurNom" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "cible" TEXT NOT NULL,
  "valeurAvant" TEXT,
  "valeurApres" TEXT,
  "horodatage" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Notification" (
  "id" TEXT PRIMARY KEY,
  "destinataire" TEXT NOT NULL,
  "canal" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "emisLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Parametre" (
  "cle" TEXT PRIMARY KEY,
  "valeur" JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS "Sauvegarde" (
  "id" TEXT PRIMARY KEY,
  "emisLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "tailleMo" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "statut" TEXT NOT NULL DEFAULT 'TERMINEE'
);

CREATE TABLE IF NOT EXISTS "OperationTraitee" (
  "cle" TEXT PRIMARY KEY,
  "statut" TEXT NOT NULL,
  "idObjet" TEXT,
  "horodatage" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Arbitrage" (
  "cle" TEXT PRIMARY KEY,
  "demandeId" TEXT NOT NULL,
  "motif" TEXT NOT NULL,
  "horodatageSaisie" TIMESTAMP(3) NOT NULL,
  "statut" TEXT NOT NULL DEFAULT 'OUVERT'
);

CREATE INDEX IF NOT EXISTS "idx_demande_statut" ON "Demande" ("statut");
CREATE INDEX IF NOT EXISTS "idx_demande_quartier" ON "Demande" ("quartierId");
CREATE INDEX IF NOT EXISTS "idx_paiement_statut" ON "Paiement" ("statut");
CREATE INDEX IF NOT EXISTS "idx_collecte_collecteur" ON "Collecte" ("collecteurId");
