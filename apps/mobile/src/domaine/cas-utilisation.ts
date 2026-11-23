import { Creneau, CreneauInvalide, Position, nouvelIdentifiant } from '@ecocollecte/noyau';
import type { Horloge } from '@ecocollecte/noyau';
import type { MotifDifficulte, MoyenPaiement } from '@ecocollecte/contrats';
import { construireCleIdempotence } from '../donnees/sqlite/outbox';
import type { NouvelleOperation } from '../donnees/sqlite/outbox';

/* ---------------------------------------------------------------------------
 * Cas d'utilisation LOCAUX — tout se joue d'abord sur l'appareil (section 11) :
 * chaque opération du terrain est écrite en base locale ET dans l'outbox
 * AVANT l'affichage optimiste ; l'horodatage retenu est celui de la SAISIE
 * (règle n° 13), jamais celui de la transmission.
 * Aucune dépendance Expo ici : testable hors appareil.
 * ------------------------------------------------------------------------- */

/** Miroir local d'une demande (affichage optimiste hors ligne). */
export interface DemandeLocale {
  id: string;
  menageId: string;
  domicileId: string;
  statut: 'EN_ATTENTE' | 'AFFECTEE' | 'EN_COURS' | 'REALISEE' | 'CONFIRMEE' | 'ANNULEE' | 'NON_HONOREE';
  creneauDebut: string;
  creneauFin: string;
  immediate: boolean;
  quantiteEstimee: number;
  montant: number;
  creeLe: string;
}

/** Miroir local d'une collecte saisie sur le terrain (preuves comprises). */
export interface CollecteLocale {
  id: string;
  demandeId: string;
  collecteurId: string;
  horodatageSaisie: string;
  latitude: number;
  longitude: number;
  precision: number;
  quantiteReelle: number;
  photoRef?: string;
  codeConfirmation: string;
  transmise: boolean;
}

/** Ports de persistance locale (implémentés par la base SQLite). */
export interface PortDemandesLocales {
  enregistrerDemande(demande: DemandeLocale): Promise<void>;
}

export interface PortCollectesLocales {
  enregistrerCollecte(collecte: CollecteLocale): Promise<void>;
}

export interface PortMissionsLocales {
  marquerMission(demandeId: string, statut: string): Promise<void>;
}

export interface PortOutboxLocal {
  ajouter(operation: NouvelleOperation): Promise<void>;
}

/** Délai minimal entre l'heure courante et le créneau (règle n° 3). */
export const DELAI_MINIMUM_CRENEAU_HEURES = 2;

/** Code de confirmation provisoire (6 chiffres) — remplacé par le code du
 *  serveur après synchronisation ; pure et déterministe par tirage. */
export function genererCodeConfirmation(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/** UC-04 (hors ligne) — demander une collecte sans réseau.
 *  Écrit la demande locale ET l'opération DEMANDE dans l'outbox : elle partira
 *  vers POST /demandes à la reconnexion, avec sa clé d'idempotence. */
export class DemanderCollecteLocale {
  constructor(
    private readonly depots: { demandes: PortDemandesLocales; outbox: PortOutboxLocal },
    private readonly horloge: Horloge,
  ) {}

  async executer(donnees: {
    menageId: string;
    domicileId: string;
    quantiteEstimee: number;
    immediate?: boolean;
    creneau?: { debut: Date; fin: Date };
    moyenPaiement?: MoyenPaiement;
  }): Promise<DemandeLocale> {
    const maintenant = this.horloge.maintenant();
    if (!Number.isInteger(donnees.quantiteEstimee) || donnees.quantiteEstimee < 1 || donnees.quantiteEstimee > 50) {
      throw new CreneauInvalide('la quantité estimée doit être comprise entre 1 et 50 sacs');
    }
    const immediate = donnees.immediate ?? false;

    let debut: Date;
    let fin: Date;
    if (immediate || !donnees.creneau) {
      // Demande immédiate : créneau de deux heures à partir de la saisie.
      debut = maintenant;
      fin = new Date(maintenant.getTime() + 2 * 60 * 60 * 1000);
    } else {
      debut = donnees.creneau.debut;
      fin = donnees.creneau.fin;
    }

    if (!immediate) {
      // Règle n° 3 : créneau postérieur à maintenant + 2 h, sauf demande immédiate.
      if (debut.getTime() < maintenant.getTime() + DELAI_MINIMUM_CRENEAU_HEURES * 60 * 60 * 1000) {
        throw new CreneauInvalide('le créneau doit commencer au moins 2 heures après l\'heure actuelle');
      }
    }
    // Vérifications de forme (futur, durée minimale) portées par le noyau.
    if (immediate) {
      if (fin.getTime() - debut.getTime() < 30 * 60 * 1000) {
        throw new CreneauInvalide('la durée minimale est de 30 minutes');
      }
    } else {
      Creneau.creer(debut, fin, this.horloge);
    }

    const id = nouvelIdentifiant('dem_att');
    const demandeLocale: DemandeLocale = {
      id,
      menageId: donnees.menageId,
      domicileId: donnees.domicileId,
      statut: 'EN_ATTENTE',
      creneauDebut: debut.toISOString(),
      creneauFin: fin.toISOString(),
      immediate,
      quantiteEstimee: donnees.quantiteEstimee,
      montant: 0,
      creeLe: maintenant.toISOString(),
    };
    await this.depots.demandes.enregistrerDemande(demandeLocale);

    const charge = {
      domicileId: donnees.domicileId,
      immediate,
      creneau: { debut: debut.toISOString(), fin: fin.toISOString() },
      quantiteEstimee: donnees.quantiteEstimee,
      moyenPaiement: donnees.moyenPaiement,
    };
    await this.depots.outbox.ajouter({
      cleIdempotence: construireCleIdempotence('dem', maintenant.getTime(), 1),
      typeOperation: 'DEMANDE',
      chargeJson: JSON.stringify(charge),
      horodatageCreation: maintenant.getTime(),
    });

    return demandeLocale;
  }
}

/** UC-14 (hors ligne) — enregistrer une collecte avec preuves.
 *  L'horodatage est celui de la SAISIE (règle n° 13) ; l'opération COLLECTE
 *  part dans l'outbox avec la clé d'idempotence (règle n° 12). */
export class EnregistrerCollecteLocale {
  constructor(
    private readonly depots: { collectes: PortCollectesLocales; missions: PortMissionsLocales; outbox: PortOutboxLocal },
    private readonly horloge: Horloge,
  ) {}

  async executer(donnees: {
    demandeId: string;
    collecteurId: string;
    quantiteReelle: number;
    position: { latitude: number; longitude: number; precision: number };
    photoRef?: string;
  }): Promise<CollecteLocale> {
    if (!Number.isInteger(donnees.quantiteReelle) || donnees.quantiteReelle < 1 || donnees.quantiteReelle > 200) {
      throw new CreneauInvalide('la quantité réelle doit être comprise entre 1 et 200 sacs');
    }
    // La position du collecteur n'est jamais bloquée : une précision faible
    // alourdit simplement le contrôle « à vérifier » côté serveur (règle n° 6).
    const position = Position.creer(
      donnees.position.latitude,
      donnees.position.longitude,
      donnees.position.precision,
      { confirmePrecisionFaible: true },
    );

    const horodatageSaisie = this.horloge.maintenant(); // HEURE DE SAISIE, pas d'envoi.
    const collecteLocale: CollecteLocale = {
      id: nouvelIdentifiant('col_loc'),
      demandeId: donnees.demandeId,
      collecteurId: donnees.collecteurId,
      horodatageSaisie: horodatageSaisie.toISOString(),
      latitude: position.latitude,
      longitude: position.longitude,
      precision: position.precision,
      quantiteReelle: donnees.quantiteReelle,
      photoRef: donnees.photoRef,
      codeConfirmation: genererCodeConfirmation(),
      transmise: false,
    };
    await this.depots.collectes.enregistrerCollecte(collecteLocale);

    const charge = {
      type: 'COLLECTE' as const,
      demandeId: donnees.demandeId,
      quantiteReelle: donnees.quantiteReelle,
      horodatageSaisie: horodatageSaisie.toISOString(),
      position: {
        latitude: position.latitude,
        longitude: position.longitude,
        precision: position.precision,
      },
      photoRef: donnees.photoRef,
      codeConfirmation: collecteLocale.codeConfirmation,
    };
    await this.depots.outbox.ajouter({
      cleIdempotence: construireCleIdempotence('col', horodatageSaisie.getTime(), 1),
      typeOperation: 'COLLECTE',
      chargeJson: JSON.stringify(charge),
      horodatageCreation: horodatageSaisie.getTime(),
    });

    await this.depots.missions.marquerMission(donnees.demandeId, 'REALISEE');
    return collecteLocale;
  }
}

/** UC-12 (hors ligne) — basculer sa disponibilité : locale + outbox. */
export class BasculerDisponibiliteLocale {
  constructor(
    private readonly depots: { outbox: PortOutboxLocal },
    private readonly horloge: Horloge,
  ) {}

  async executer(disponible: boolean): Promise<{ disponible: boolean }> {
    const maintenant = this.horloge.maintenant();
    const charge = {
      type: 'DISPONIBILITE' as const,
      disponible,
      horodatageSaisie: maintenant.toISOString(),
    };
    await this.depots.outbox.ajouter({
      cleIdempotence: construireCleIdempotence('dis', maintenant.getTime(), 1),
      typeOperation: 'DISPONIBILITE',
      chargeJson: JSON.stringify(charge),
      horodatageCreation: maintenant.getTime(),
    });
    return { disponible };
  }
}

/** UC-15 (hors ligne) — signaler une difficulté : locale + outbox. */
export class SignalerDifficulteLocale {
  constructor(
    private readonly depots: { missions: PortMissionsLocales; outbox: PortOutboxLocal },
    private readonly horloge: Horloge,
  ) {}

  async executer(donnees: {
    demandeId: string;
    motif: MotifDifficulte;
    commentaire?: string;
    position?: { latitude: number; longitude: number; precision: number };
    photoRef?: string;
  }): Promise<{ enregistree: boolean }> {
    const maintenant = this.horloge.maintenant();
    const charge = {
      type: 'DIFFICULTE' as const,
      demandeId: donnees.demandeId,
      motif: donnees.motif,
      commentaire: donnees.commentaire,
      horodatageSaisie: maintenant.toISOString(),
      position: donnees.position,
      photoRef: donnees.photoRef,
    };
    await this.depots.outbox.ajouter({
      cleIdempotence: construireCleIdempotence('dif', maintenant.getTime(), 1),
      typeOperation: 'DIFFICULTE',
      chargeJson: JSON.stringify(charge),
      horodatageCreation: maintenant.getTime(),
    });
    await this.depots.missions.marquerMission(donnees.demandeId, 'NON_HONOREE');
    return { enregistree: true };
  }
}
