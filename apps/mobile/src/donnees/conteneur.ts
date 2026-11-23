import { HorlogeSysteme } from '@ecocollecte/noyau';
import type { CreationDemande, MissionDTO } from '@ecocollecte/contrats';
import {
  BasculerDisponibiliteLocale,
  DemanderCollecteLocale,
  EnregistrerCollecteLocale,
  SignalerDifficulteLocale,
} from '../domaine/cas-utilisation';
import type { DemandeLocale, CollecteLocale } from '../domaine/cas-utilisation';
import { BaseLocale } from './sqlite/base';
import type { SessionLocale } from './sqlite/base';
import { ClientApi } from './client-api';
import type { DepotJetons, PaireJetons } from './client-api';
import { ServiceSynchronisation } from './synchronisation';
import type { BilanSynchronisation } from './synchronisation';
import { ServiceCartographieMobile } from './cartographie';
import { useMagasinSession, useMagasinSynchro, type SessionLocale as SessionEtat } from '../etat/magasins';

/* ---------------------------------------------------------------------------
 * Assemblage (composition racine) : ouvre la base SQLite, construit le client
 * API, le service de synchronisation, le service de cartographie et les cas
 * d'utilisation locaux. Un seul conteneur par exécution.
 * ------------------------------------------------------------------------- */

export interface Conteneur {
  base: BaseLocale;
  api: ClientApi;
  synchronisation: ServiceSynchronisation;
  carte: ServiceCartographieMobile;
  cas: {
    demanderCollecte: DemanderCollecteLocale;
    enregistrerCollecte: EnregistrerCollecteLocale;
    basculerDisponibilite: BasculerDisponibiliteLocale;
    signalerDifficulte: SignalerDifficulteLocale;
  };
}

let conteneur: Conteneur | null = null;
let promesse: Promise<Conteneur> | null = null;
/** Jetons connus avant l'ouverture de la session dans le magasin. */
let jetonsVolants: PaireJetons | null = null;

/** Paramètre local mémorisant l'adresse de l'API choisie sur l'appareil. */
export const CLE_ADRESSE_SERVEUR = 'adresse_serveur';

/** Change et mémorise l'adresse de l'API (écrans de connexion). */
export async function definirAdresseServeur(adresse: string): Promise<void> {
  const { api, base } = await obtenirConteneur();
  api.definirAdresseServeur(adresse);
  await base.ecrireParametre(CLE_ADRESSE_SERVEUR, api.adresseServeur());
}

/** Conteneur unique (idempotent) — appelé au démarrage puis à la demande. */
export function obtenirConteneur(): Promise<Conteneur> {
  if (conteneur) {
    return Promise.resolve(conteneur);
  }
  if (!promesse) {
    promesse = construire().then((instance) => {
      conteneur = instance;
      return instance;
    });
  }
  return promesse;
}

async function construire(): Promise<Conteneur> {
  const base = await BaseLocale.ouvrir();
  const horloge = new HorlogeSysteme();

  const depotJetons: DepotJetons = {
    lire: () => {
      const session = useMagasinSession.getState().session;
      if (session) {
        return { jeton: session.jeton, rafraichissement: session.rafraichissement };
      }
      return jetonsVolants;
    },
    enregistrer: (paire) => {
      jetonsVolants = paire;
      const session = useMagasinSession.getState().session;
      if (session) {
        useMagasinSession.getState().remplacerJetons(paire.jeton, paire.rafraichissement);
        void base.enregistrerSession({ ...session, jeton: paire.jeton, rafraichissement: paire.rafraichissement });
      }
    },
  };

  // Adresse du serveur choisie sur l'appareil (écran de connexion), sinon celle de la compilation.
  const adresseEnregistree = await base.lireParametre(CLE_ADRESSE_SERVEUR);
  const api = new ClientApi({ depotJetons, baseUrl: adresseEnregistree ?? undefined });

  /* Ports du service de synchronisation. */
  const portLecture = {
    lireOperations: () => base.lireOperations(),
    supprimerOperations: (clees: string[]) => base.supprimerOperations(clees),
    incrementerTentatives: (clees: string[]) => base.incrementerTentatives(clees),
  };
  const portEnvoi = {
    envoyerLot: async (lot: Parameters<ClientApi['envoyerLotSynchronisation']>[0], cleLot: string) => {
      const reponse = await api.envoyerLotSynchronisation(lot, cleLot);
      return reponse.resultats;
    },
    envoyerDemandeDirecte: async (cle: string, charge: unknown) => {
      await api.creerDemande(charge as CreationDemande, cle);
    },
  };
  const portArbitrage = {
    marquerEnArbitrage: async (cle: string, message: string) => {
      await base.ecrireParametre(`arbitrage:${cle}`, message);
      useMagasinSynchro.getState().ajouterMessagesArbitrage([message]);
    },
  };
  const synchronisation = new ServiceSynchronisation(portLecture, portEnvoi, portArbitrage);

  const carte = new ServiceCartographieMobile({
    parametres: {
      lire: (cle) => base.lireParametre(cle),
      ecrire: (cle, valeur) => base.ecrireParametre(cle, valeur),
    },
    itineraireApi: { itineraireMission: (demandeId) => api.itineraireMission(demandeId) },
  });

  /* Ports des cas d'utilisation locaux → base SQLite. */
  const portDemandes = {
    enregistrerDemande: async (demande: DemandeLocale) => {
      await base.enregistrerDemande({
        id: demande.id,
        menageId: demande.menageId,
        domicileId: demande.domicileId,
        quartierId: '',
        quartierNom: '',
        type: 'PONCTUELLE',
        statut: demande.statut,
        creneauDebut: demande.creneauDebut,
        creneauFin: demande.creneauFin,
        immediate: demande.immediate,
        quantiteEstimee: demande.quantiteEstimee,
        montant: demande.montant,
        grilleVersion: 1,
        collecteurId: null,
        diffuseeAuxCollecteurs: false,
        creeLe: demande.creeLe,
        localeNonSynchronisee: true,
      });
    },
  };
  const portCollectes = {
    enregistrerCollecte: async (collecte: CollecteLocale) => {
      await base.enregistrerCollecte({
        id: collecte.id,
        demandeId: collecte.demandeId,
        collecteurId: collecte.collecteurId,
        horodatageSaisie: collecte.horodatageSaisie,
        latitude: collecte.latitude,
        longitude: collecte.longitude,
        precision: collecte.precision,
        quantiteReelle: collecte.quantiteReelle,
        photoRef: collecte.photoRef ?? null,
        codeConfirmation: collecte.codeConfirmation,
        confirmee: false,
        aVerifier: false,
        transmise: collecte.transmise,
      });
    },
  };
  const portMissions = {
    marquerMission: async (demandeId: string, statut: string) => {
      await base.marquerMission(demandeId, statut);
    },
  };
  const portOutbox = {
    ajouter: async (operation: {
      cleIdempotence: string;
      typeOperation: string;
      chargeJson: string;
      horodatageCreation?: number;
    }) => {
      await base.ajouterOperation(operation);
      const total = await base.compterOperations();
      useMagasinSynchro.getState().definirNombreOperationsEnAttente(total);
    },
  };

  const cas = {
    demanderCollecte: new DemanderCollecteLocale({ demandes: portDemandes, outbox: portOutbox }, horloge),
    enregistrerCollecte: new EnregistrerCollecteLocale(
      { collectes: portCollectes, missions: portMissions, outbox: portOutbox },
      horloge,
    ),
    basculerDisponibilite: new BasculerDisponibiliteLocale({ outbox: portOutbox }, horloge),
    signalerDifficulte: new SignalerDifficulteLocale({ missions: portMissions, outbox: portOutbox }, horloge),
  };

  const instance: Conteneur = { base, api, synchronisation, carte, cas };
  useMagasinSynchro
    .getState()
    .definirNombreOperationsEnAttente(await base.compterOperations());
  return instance;
}

/* --- Actions transverses ------------------------------------------------- */

/** Ouvre la session : magasin, jetons du client et persistance SQLite. */
export async function ouvrirSession(session: SessionEtat): Promise<void> {
  const { api, base } = await obtenirConteneur();
  api.configurerJetons({ jeton: session.jeton, rafraichissement: session.rafraichissement });
  useMagasinSession.getState().ouvrirSession(session);
  await base.enregistrerSession(session as SessionLocale);
}

/** Ferme la session (déconnexion) : mémoire et base locale. */
export async function fermerSession(): Promise<void> {
  const { base } = await obtenirConteneur();
  jetonsVolants = null;
  useMagasinSession.getState().fermerSession();
  await base.viderSession();
}

/** Restitue la session persistée au démarrage, si elle existe. */
export async function restaurerSession(): Promise<SessionEtat | null> {
  const { api, base } = await obtenirConteneur();
  const session = await base.lireSession();
  if (!session) {
    return null;
  }
  api.configurerJetons({ jeton: session.jeton, rafraichissement: session.rafraichissement });
  useMagasinSession.getState().ouvrirSession({
    jeton: session.jeton,
    rafraichissement: session.rafraichissement,
    role: session.role as SessionEtat['role'],
    utilisateurId: session.utilisateurId,
    telephone: session.telephone,
    nom: session.nom,
  });
  return session as unknown as SessionEtat;
}

/** Envoi explicite de la file (bouton « Envoyer maintenant »). */
export async function synchroniserMaintenant(): Promise<BilanSynchronisation> {
  const { synchronisation, base } = await obtenirConteneur();
  useMagasinSynchro.getState().definirEnvoiEnCours(true);
  try {
    const bilan = await synchronisation.envoyerTout();
    useMagasinSynchro
      .getState()
      .definirNombreOperationsEnAttente(await base.compterOperations());
    if (bilan.messagesArbitrage.length > 0) {
      useMagasinSynchro
        .getState()
        .ajouterMessagesArbitrage(bilan.messagesArbitrage.map((message) => message.message));
    }
    return bilan;
  } finally {
    useMagasinSynchro.getState().definirEnvoiEnCours(false);
  }
}

/** Rafraîchit le compteur d'opérations en attente (bandeau). */
export async function rafraichirCompteurOutbox(): Promise<void> {
  const { base } = await obtenirConteneur();
  useMagasinSynchro.getState().definirNombreOperationsEnAttente(await base.compterOperations());
}

/** Sauvegarde locale des missions (miroir consultable hors ligne). */
export async function sauvegarderMissions(missions: MissionDTO[]): Promise<void> {
  const { base } = await obtenirConteneur();
  for (const mission of missions) {
    await base.enregistrerMission({
      demandeId: mission.demandeId,
      menageNom: mission.menageNom,
      menageTelephone: mission.menageTelephone,
      domicileLatitude: mission.domicile.position.latitude,
      domicileLongitude: mission.domicile.position.longitude,
      repereAcces: mission.domicile.repereAcces,
      quartierNom: mission.domicile.quartierNom,
      creneauDebut: mission.creneau.debut,
      creneauFin: mission.creneau.fin,
      quantiteEstimee: mission.quantiteEstimee,
      statut: mission.statut,
      distanceMetres: mission.distanceMetres ?? null,
      enArbitrage: false,
    });
  }
}
