import {
  ErreurMetier,
  Horloge,
  Introuvable,
  Position,
  TypesEvenement,
  evenement,
  nouvelIdentifiant,
} from '@ecocollecte/noyau';
import type { BusEvenements } from '@ecocollecte/noyau';
import { Collecte, Difficulte, Evaluation } from '../domaine/entites';
import type { MotifDifficulte } from '../domaine/entites';
import type {
  CompteurDifficultes,
  DepotDifficultes,
  DepotEvaluations,
  EcritureCollectes,
  GestionDisponibilite,
  LectureCollectes,
  LectureDomicilesCollecte,
  LectureMissions,
  ManipulationDemandes,
} from '../domaine/ports';
import { PARAMETRES_DEFAUT } from '@ecocollecte/noyau';

/* ---------------------------------------------------------------------------
 * UC-12 à UC-15 — disponibilité, missions, preuves de collecte, difficultés.
 * Le cœur du mode hors ligne : EnregistrerCollecte et SignalerDifficulte
 * reçoivent l'horodatage SAISI SUR LE TERRAIN (règle 13) et sont idempotents
 * par clé d'opération (règle 12, gérée par la synchronisation).
 * ------------------------------------------------------------------------- */

/** UC-12 — basculer sa disponibilité. */
export class BasculerDisponibilite {
  constructor(private readonly gestion: GestionDisponibilite) {}

  async executer(collecteurId: string, disponible: boolean) {
    await this.gestion.basculer(collecteurId, disponible);
    return { collecteurId, disponible };
  }
}

/** UC-13 — consulter les missions du jour (tri créneau puis proximité). */
export class ConsulterMissions {
  constructor(private readonly missions: LectureMissions) {}

  async executer(collecteurId: string) {
    const missions = await this.missions.missionsDuCollecteur(collecteurId);
    return missions.sort((a, b) => {
      const parCreneau = a.creneau.debut.localeCompare(b.creneau.debut);
      if (parCreneau !== 0) {
        return parCreneau;
      }
      return (a.distanceMetres ?? Number.MAX_SAFE_INTEGER) - (b.distanceMetres ?? Number.MAX_SAFE_INTEGER);
    });
  }
}

/** UC-13 — accepter une mission : affecte la demande au collecteur. */
export class AccepterMission {
  constructor(private readonly demandes: ManipulationDemandes, private readonly bus: BusEvenements) {}

  async executer(collecteurId: string, demandeId: string) {
    const demande = await this.demandes.trouver(demandeId);
    if (!demande || !demande.diffusee || demande.statut !== 'EN_ATTENTE') {
      throw new ErreurMetier('DEMANDE_DEJA_AFFECTEE', 'Mission introuvable ou déjà attribuée.', {
        demandeId,
      });
    }
    const affectee = await this.demandes.affecter(demandeId, collecteurId);
    if (!affectee) {
      throw new ErreurMetier('DEMANDE_DEJA_AFFECTEE', 'Mission déjà attribuée à un autre collecteur.', {
        demandeId,
      });
    }
    await this.bus.publier(
      evenement(TypesEvenement.DEMANDE_DIFFUSABLE, { demandeId, collecteurId, acceptee: true }),
    );
    return { demandeId, collecteurId, statut: 'AFFECTEE' };
  }
}

/** UC-13 — refuser une mission : aucune sanction, la demande reste disponible aux autres. */
export class RefuserMission {
  constructor() {}

  async executer(_collecteurId: string, _demandeId: string) {
    return { refusee: true };
  }
}

/**
 * UC-14 — enregistrer la collecte effectuée, avec ses preuves.
 * L'écart position collecteur / domicile au-delà du rayon marque la collecte
 * « à vérifier » et la remonte à l'opérateur, SANS la bloquer (règle 6).
 */
export class EnregistrerCollecte {
  constructor(
    private readonly demandes: ManipulationDemandes,
    private readonly domiciles: LectureDomicilesCollecte,
    private readonly collectes: EcritureCollectes,
    private readonly bus: BusEvenements,
    private readonly horloge: Horloge,
    private readonly rayonVerificationMetres = PARAMETRES_DEFAUT.RAYON_VERIFICATION_COLLECTE_METRES,
  ) {}

  async executer(collecteurId: string, donnees: {
    demandeId: string;
    quantiteReelle: number;
    horodatageSaisie: Date;
    position: { latitude: number; longitude: number; precision: number };
    photoRef?: string;
    /** Code déjà remis au ménage hors ligne ; à défaut, le serveur en tire un. */
    codeConfirmation?: string;
  }) {
    const demande = await this.demandes.trouver(donnees.demandeId);
    if (!demande) {
      throw new Introuvable('Demande');
    }
    if (demande.collecteurId && demande.collecteurId !== collecteurId) {
      throw new ErreurMetier('DEMANDE_DEJA_AFFECTEE', 'Cette mission est affectée à un autre collecteur.');
    }
    if (demande.statut === 'ANNULEE') {
      // Conflit hors ligne : la demande a été annulée pendant que le collecteur travaillait.
      // Règle du cahier des charges : jamais de résolution silencieuse.
      throw new ErreurMetier(
        'CONFLIT_DEMANDE_ANNULEE',
        'La demande a été annulée : cette collecte est transmise à l’opérateur pour arbitrage.',
        { demandeId: donnees.demandeId },
      );
    }
    const positionCollecteur = Position.creer(
      donnees.position.latitude,
      donnees.position.longitude,
      donnees.position.precision,
    );
    const positionDomicile = await this.domiciles.positionDuDomicile(demande.domicileId);
    const domicile = positionDomicile
      ? Position.creer(positionDomicile.latitude, positionDomicile.longitude, 10, {
          confirmePrecisionFaible: true,
        })
      : positionCollecteur;

    const collecte = Collecte.enregistrer({
      id: nouvelIdentifiant('col'),
      demandeId: donnees.demandeId,
      collecteurId,
      horodatageSaisie: donnees.horodatageSaisie,
      position: positionCollecteur,
      quantiteReelle: donnees.quantiteReelle,
      photoRef: donnees.photoRef,
      domicile,
      rayonVerificationMetres: this.rayonVerificationMetres,
      genererCode: () =>
        donnees.codeConfirmation ?? String(Math.floor(100000 + Math.random() * 900000)),
    });
    await this.collectes.enregistrer(collecte);
    await this.demandes.realiser(donnees.demandeId, donnees.horodatageSaisie);

    await this.bus.publier(
      evenement(TypesEvenement.COLLECTE_ENREGISTREE, {
        demandeId: donnees.demandeId,
        collecteId: collecte.id,
        menageId: demande.menageId,
        quantiteReelle: donnees.quantiteReelle,
      }),
    );
    if (collecte.estAVerifier()) {
      await this.bus.publier(
        evenement(TypesEvenement.COLLECTE_A_VERIFIER, {
          demandeId: donnees.demandeId,
          collecteId: collecte.id,
          ecartMetres: collecte.lireEcartMetres(),
          quartierId: demande.quartierId,
        }),
      );
    }
    return collecte;
  }
}

/**
 * UC-15 — signaler une difficulté. Trois « domicile inaccessible » sur un
 * même domicile déclenchent la proposition d'un point de remise (règle 15).
 */
export class SignalerDifficulte {
  constructor(
    private readonly demandes: ManipulationDemandes,
    private readonly difficultes: DepotDifficultes,
    private readonly compteur: CompteurDifficultes,
    private readonly bus: BusEvenements,
    private readonly horloge: Horloge,
    private readonly seuil = PARAMETRES_DEFAUT.SEUIL_DIFFICULTES_REPETEES,
  ) {}

  async executer(collecteurId: string, donnees: {
    demandeId: string;
    motif: MotifDifficulte;
    commentaire?: string;
    horodatageSaisie: Date;
    position?: { latitude: number; longitude: number; precision: number };
    photoRef?: string;
  }) {
    const demande = await this.demandes.trouver(donnees.demandeId);
    if (!demande) {
      throw new Introuvable('Demande');
    }
    const difficulte = Difficulte.signaler({
      id: nouvelIdentifiant('dif'),
      demandeId: donnees.demandeId,
      collecteurId,
      motif: donnees.motif,
      commentaire: donnees.commentaire,
      horodatageSaisie: donnees.horodatageSaisie,
      position: donnees.position
        ? Position.creer(donnees.position.latitude, donnees.position.longitude, donnees.position.precision)
        : undefined,
      photoRef: donnees.photoRef,
    });
    await this.difficultes.enregistrer(difficulte);
    await this.demandes.marquerNonHonoree(donnees.demandeId);

    await this.bus.publier(
      evenement(TypesEvenement.DIFFICULTE_SIGNALEE, {
        demandeId: donnees.demandeId,
        motif: donnees.motif,
        menageId: demande.menageId,
        domicileId: demande.domicileId,
      }),
    );

    // Règle 15 : seuil de difficultés répétées sur un même domicile.
    const repetitions = await this.compteur.compterParDomicile(demande.domicileId, 'DOMICILE_INACCESSIBLE');
    if (donnees.motif === 'DOMICILE_INACCESSIBLE' && repetitions >= this.seuil) {
      await this.bus.publier(
        evenement(TypesEvenement.DIFFICULTE_REPETEE, {
          domicileId: demande.domicileId,
          repetitions,
          proposition: 'point de remise de proximité',
        }),
      );
    }
    return difficulte;
  }
}

/** UC-08 (évaluation) — noter une collecte confirmée, avant l'irréversibilité (règle 7). */
export class EvaluerCollecte {
  constructor(
    private readonly collectes: LectureCollectes,
    private readonly evaluations: DepotEvaluations,
    private readonly horloge: Horloge,
    private readonly delaiIrreversibiliteHeures = PARAMETRES_DEFAUT.DELAI_IRREVERSIBILITE_HEURES,
  ) {}

  async executer(menageId: string, donnees: {
    demandeId: string;
    note: number;
    commentaire?: string;
  }) {
    const collecte = await this.collectes.parDemande(donnees.demandeId);
    if (!collecte) {
      throw new Introuvable('Collecte');
    }
    if (!collecte.modifiableEncore(this.horloge.maintenant(), this.delaiIrreversibiliteHeures)) {
      throw new ErreurMetier(
        'CONFIRMATION_TARDIVE',
        'Le délai de modification est dépassé : la collecte est confirmée depuis plus de 48 heures.',
      );
    }
    const evaluation = Evaluation.creer({
      id: nouvelIdentifiant('eva'),
      collecteId: collecte.id,
      menageId,
      note: donnees.note,
      commentaire: donnees.commentaire,
      date: this.horloge.maintenant(),
    });
    await this.evaluations.enregistrer(evaluation);
    return evaluation;
  }
}

/** Performances du jour d'un collecteur (quantités, missions, à vérifier). */
export class ConsulterPerformances {
  constructor(private readonly collectes: LectureCollectes, private readonly horloge: Horloge) {}

  async executer(collecteurId: string) {
    const debutJour = this.horloge.maintenant();
    debutJour.setHours(0, 0, 0, 0);
    const collectes = await this.collectes.parCollecteur(collecteurId, debutJour);
    return {
      collectes: collectes.length,
      quantiteTotale: collectes.reduce((total, c) => total + c.lireQuantiteReelle(), 0),
      aVerifier: collectes.filter((c) => c.estAVerifier()).length,
    };
  }
}
