import {
  Creneau,
  ErreurMetier,
  Horloge,
  ImpayeBloquant,
  Introuvable,
  Montant,
  QuartierNonDesservi,
  TarifIntrouvable,
  Telephone,
  TropDeDemandesEnAttente,
  TypesEvenement,
  evenement,
  nouvelIdentifiant,
} from '@ecocollecte/noyau';
import type { BusEvenements, Position } from '@ecocollecte/noyau';
import { Abonnement, DemandeCollecte } from '../domaine/entites';
import type { Formule } from '../domaine/entites';
import type { FiltreDemandes } from '../domaine/ports';
import type {
  DepotAbonnements,
  DepotFormules,
  DepotInscriptionsPassage,
  DepotZonesDemandees,
  EcritureDemandes,
  LectureCollectesDemande,
  LectureDemandes,
  LectureImpayes,
  LecturePassagesDemande,
  LectureQuartiersDemande,
  NotificateurDemande,
} from '../domaine/ports';
import type { ServiceTarification } from '../../paiement/domaine/ports';

/* ---------------------------------------------------------------------------
 * UC-04 à UC-08 — demande de collecte, calendrier, abonnement, confirmation.
 * Toutes les règles de gestion 1, 2, 3, 4, 5, 8, 11 et 12 sont portées ici,
 * sans base ni réseau dans les tests (ports doublés).
 * ------------------------------------------------------------------------- */

export interface ParametresDemande {
  maxDemandesSimultanees: number;
  delaiMinimalCreneauHeures: number;
}

/**
 * UC-04 — créer une demande de collecte à la demande.
 * Vérifie la couverture du quartier (1), le plafond de demandes simultanées (2),
 * le créneau (3), les impayés bloquants, l'abonnement actif (5) et fige la
 * tarification appliquée (11). La diffusion aux collecteurs suit la règle 4.
 */
export class CreerDemande {
  constructor(
    private readonly demandes: EcritureDemandes,
    private readonly lecture: LectureDemandes,
    private readonly quartiers: LectureQuartiersDemande,
    private readonly impayes: LectureImpayes,
    private readonly tarification: ServiceTarification,
    private readonly abonnements: DepotAbonnements,
    private readonly zonesDemandees: DepotZonesDemandees,
    private readonly bus: BusEvenements,
    private readonly horloge: Horloge,
    private readonly parametres: ParametresDemande,
  ) {}

  async executer(
    menage: { id: string; telephone: Telephone },
    donnees: {
      domicileId: string;
      position: Position;
      creneau?: { debut: Date; fin: Date };
      immediate: boolean;
      quantiteEstimee: number;
    },
  ): Promise<DemandeCollecte> {
    const maintenant = this.horloge.maintenant();

    // Impayé bloquant : aucune nouvelle demande tant qu'un paiement a échoué.
    const impayes = await this.impayes.impayesBloquants(menage.id);
    if (impayes.length > 0) {
      throw new ImpayeBloquant(impayes.reduce((total, i) => total + i.montant, 0));
    }

    // Règle 1 : quartier couvert par le service, sinon zone demandée enregistrée.
    const quartier = await this.quartiers.quartierContenant(donnees.position);
    if (!quartier || !quartier.ouvert) {
      await this.zonesDemandees.enregistrer({
        position: {
          latitude: donnees.position.latitude,
          longitude: donnees.position.longitude,
        },
        quartierId: quartier?.id,
        horodatage: maintenant,
      });
      throw new QuartierNonDesservi({
        latitude: donnees.position.latitude,
        longitude: donnees.position.longitude,
      });
    }

    // Règle 5 : un ménage abonné actif ne paie pas à l'unité.
    const abonnementActif = await this.abonnements.actifPourDomicile(donnees.domicileId);
    const type = abonnementActif ? 'ABONNEMENT' : 'PONCTUELLE';
    let montant = Montant.ZERO;
    let grilleVersion = 0;

    let creneau: Creneau;
    if (donnees.immediate) {
      // Demande immédiate : créneau par défaut de deux heures à partir de maintenant.
      creneau = Creneau.creer(
        donnees.creneau?.debut ?? new Date(maintenant.getTime() + 15 * 60_000),
        donnees.creneau?.fin ?? new Date(maintenant.getTime() + 2 * 60 * 60 * 1000),
        { maintenant: () => new Date(maintenant.getTime() - 60_000) },
      );
    } else {
      if (!donnees.creneau) {
        throw new ErreurMetier('CRENEAU_INVALIDE', 'Un créneau est requis pour une demande programmée.');
      }
      // Règle 3 : créneau au moins deux heures après l'heure courante.
      const limite = new Date(
        maintenant.getTime() + this.parametres.delaiMinimalCreneauHeures * 60 * 60 * 1000,
      );
      if (donnees.creneau.debut < limite) {
        throw new ErreurMetier(
          'CRENEAU_INVALIDE',
          `Le créneau doit commencer au moins ${this.parametres.delaiMinimalCreneauHeures} heures après l'heure courante, ou passer en demande immédiate.`,
        );
      }
      creneau = Creneau.creer(donnees.creneau.debut, donnees.creneau.fin, this.horloge);
    }

    if (!abonnementActif) {
      // Règle 2 : deux demandes ponctuelles simultanées en attente au maximum.
      const enAttente = await this.lecture.enAttentePonctuelles(menage.id);
      if (enAttente >= this.parametres.maxDemandesSimultanees) {
        throw new TropDeDemandesEnAttente(this.parametres.maxDemandesSimultanees);
      }
      // Règle 11 : tarif de la grille en vigueur, figé à la création.
      const tarif = await this.tarification.tarifPour(quartier.id, 'PONCTUELLE');
      if (!tarif) {
        throw new TarifIntrouvable(quartier.id, 'PONCTUELLE');
      }
      montant = Montant.creer(tarif.prix);
      grilleVersion = tarif.version;
    }

    const demande = DemandeCollecte.creer({
      id: nouvelIdentifiant('dem'),
      menageId: menage.id,
      domicileId: donnees.domicileId,
      quartierId: quartier.id,
      type,
      creneau,
      immediate: donnees.immediate,
      quantiteEstimee: donnees.quantiteEstimee,
      montant,
      grilleVersion,
      creeLe: maintenant,
    });
    await this.demandes.enregistrer(demande);

    // Règle 4 : diffusion aux collecteurs — immédiate pour un abonné ou un
    // quartier en paiement après service ; sinon différée jusqu'à encaissement.
    const paiementApresService = await this.quartiers.paiementApresService(quartier.id);
    if (demande.estDiffuseeAuxCollecteurs() || paiementApresService) {
      demande.diffuser();
      await this.demandes.enregistrer(demande);
      await this.bus.publier(
        evenement(TypesEvenement.DEMANDE_DIFFUSABLE, {
          demandeId: demande.id,
          quartierId: quartier.id,
          menageId: menage.id,
        }),
      );
    } else {
      await this.bus.publier(
        evenement(TypesEvenement.DEMANDE_CREEE, {
          demandeId: demande.id,
          quartierId: quartier.id,
          menageId: menage.id,
          montant: montant.valeur,
        }),
      );
    }
    return demande;
  }
}

/** Consultation d'une demande (propriétaire ou exploitation). */
export class ConsulterDemande {
  constructor(private readonly lecture: LectureDemandes) {}

  async executer(demandeId: string) {
    const demande = await this.lecture.parId(demandeId);
    if (!demande) {
      throw new Introuvable('Demande');
    }
    return demande;
  }
}

/** Consultation filtrée (supervision, historique ménage). */
export class ConsulterDemandes {
  constructor(private readonly lecture: LectureDemandes) {}

  async executer(filtre?: FiltreDemandes) {
    return this.lecture.lister(filtre);
  }
}

/** Report du créneau — uniquement avant affectation. */
export class ReporterDemande {
  constructor(
    private readonly lecture: LectureDemandes,
    private readonly demandes: EcritureDemandes,
    private readonly horloge: Horloge,
    private readonly delaiMinimalHeures: number,
  ) {}

  async executer(menageId: string, demandeId: string, creneau: { debut: Date; fin: Date }) {
    const demande = await this.lecture.parId(demandeId);
    if (!demande || demande.menageId !== menageId) {
      throw new Introuvable('Demande');
    }
    const limite = new Date(
      this.horloge.maintenant().getTime() + this.delaiMinimalHeures * 60 * 60 * 1000,
    );
    if (creneau.debut < limite) {
      throw new ErreurMetier('CRENEAU_INVALIDE', 'Le nouveau créneau doit rester suffisamment éloigné.');
    }
    demande.reporter(Creneau.creer(creneau.debut, creneau.fin, this.horloge));
    await this.demandes.enregistrer(demande);
    return demande;
  }
}

/** Annulation par le ménage — uniquement avant démarrage. */
export class AnnulerDemande {
  constructor(
    private readonly lecture: LectureDemandes,
    private readonly demandes: EcritureDemandes,
    private readonly bus: BusEvenements,
  ) {}

  async executer(menageId: string, demandeId: string, _motif: string) {
    const demande = await this.lecture.parId(demandeId);
    if (!demande || demande.menageId !== menageId) {
      throw new Introuvable('Demande');
    }
    if (!demande.estAnnulable()) {
      throw new ErreurMetier('DEMANDE_NON_ANNULABLE', `La demande est déjà ${demande.lireStatut()}.`, {
        statut: demande.lireStatut(),
      });
    }
    demande.annuler();
    await this.demandes.enregistrer(demande);
    await this.bus.publier(
      evenement(TypesEvenement.DEMANDE_ANNULEE, { demandeId, menageId }),
    );
    return demande;
  }
}

/**
 * UC-08 — confirmer une collecte par son code à six chiffres.
 * La confirmation publie COLLECTE_CONFIRMEE : les points sont crédités à ce
 * moment-là, jamais avant (règle n° 9).
 */
export class ConfirmerDemande {
  constructor(
    private readonly lecture: LectureDemandes,
    private readonly demandes: EcritureDemandes,
    private readonly collectes: LectureCollectesDemande,
    private readonly bus: BusEvenements,
    private readonly horloge: Horloge,
    private readonly delaiIrreversibiliteHeures: number,
  ) {}

  async executer(menageId: string, demandeId: string, codeConfirmation: string) {
    const demande = await this.lecture.parId(demandeId);
    if (!demande || demande.menageId !== menageId) {
      throw new Introuvable('Demande');
    }
    if (demande.lireStatut() === 'CONFIRMEE') {
      return demande; // idempotent : déjà confirmée
    }
    const collecte = await this.collectes.parDemande(demandeId);
    if (!collecte) {
      throw new Introuvable('Collecte');
    }
    if (collecte.codeConfirmation !== codeConfirmation) {
      throw new ErreurMetier('CODE_CONFIRMATION_INVALIDE', 'Code de confirmation erroné.');
    }
    if (demande.lireStatut() !== 'REALISEE') {
      throw new ErreurMetier(
        'DEMANDE_NON_CONFIRMABLE',
        `La demande est ${demande.lireStatut()} : aucune confirmation n'est attendue.`,
      );
    }
    // Règle 7 : au-delà du délai, la confirmation automatique est déjà passée.
    const ageHeures = (this.horloge.maintenant().getTime() - collecte.horodatage.getTime()) / 3_600_000;
    if (ageHeures > this.delaiIrreversibiliteHeures) {
      throw new ErreurMetier(
        'CONFIRMATION_TARDIVE',
        'Le délai de confirmation est dépassé, la collecte a été confirmée automatiquement.',
        { horodatage: collecte.horodatage.toISOString() },
      );
    }
    demande.confirmer();
    await this.demandes.enregistrer(demande);
    await this.publierConfirmation(demande);
    return demande;
  }

  private async publierConfirmation(demande: DemandeCollecte) {
    await this.bus.publier(
      evenement(TypesEvenement.DEMANDE_CONFIRMEE, { demandeId: demande.id, menageId: demande.menageId }),
    );
    await this.bus.publier(
      evenement(TypesEvenement.COLLECTE_CONFIRMEE, {
        demandeId: demande.id,
        menageId: demande.menageId,
        domicileId: demande.domicileId,
        type: demande.type,
      }),
    );
  }
}

/**
 * Règle n° 8 — sans contestation sous 24 h, la collecte est réputée confirmée.
 * Exécuté périodiquement (planificateur) : aucun ménage, aucun collecteur.
 */
export class ConfirmerAutomatiquement {
  constructor(
    private readonly lecture: LectureDemandes,
    private readonly demandes: EcritureDemandes,
    private readonly bus: BusEvenements,
    private readonly horloge: Horloge,
    private readonly delaiHeures: number,
  ) {}

  async executer(): Promise<number> {
    const realisees = await this.lecture.lister({ statut: 'REALISEE' });
    let confirmees = 0;
    for (const demande of realisees) {
      const realiseeLe = demande.lireRealiseeLe();
      if (!realiseeLe) {
        continue;
      }
      const ageHeures = (this.horloge.maintenant().getTime() - realiseeLe.getTime()) / 3_600_000;
      if (ageHeures < this.delaiHeures) {
        continue;
      }
      demande.confirmerAutomatiquement();
      await this.demandes.enregistrer(demande);
      confirmees += 1;
      await this.bus.publier(
        evenement(TypesEvenement.COLLECTE_CONFIRMEE, {
          demandeId: demande.id,
          menageId: demande.menageId,
          domicileId: demande.domicileId,
          type: demande.type,
        }),
      );
    }
    return confirmees;
  }
}

/**
 * Règle n° 4 — écouteur : un paiement confirmé débloque la diffusion de la
 * demande aux collecteurs du quartier.
 */
export class DiffuserSurPaiementConfirme {
  constructor(
    private readonly lecture: LectureDemandes,
    private readonly demandes: EcritureDemandes,
    private readonly quartiers: LectureQuartiersDemande,
    private readonly notificateur: NotificateurDemande,
    private readonly bus: BusEvenements,
  ) {}

  sAbonner(bus: BusEvenements): void {
    bus.abonner(TypesEvenement.PAIEMENT_CONFIRME, async (evenementDomaine) => {
      const demandeId = String(evenementDomaine.donnees.demandeId ?? '');
      if (!demandeId) {
        return;
      }
      const demande = await this.lecture.parId(demandeId);
      if (!demande || demande.estDiffuseeAuxCollecteurs()) {
        return;
      }
      if (demande.lireStatut() === 'ANNULEE' || demande.lireStatut() === 'NON_HONOREE') {
        return;
      }
      demande.diffuser();
      await this.demandes.enregistrer(demande);
      await this.bus.publier(
        evenement(TypesEvenement.DEMANDE_DIFFUSABLE, {
          demandeId,
          quartierId: demande.quartierId,
          menageId: demande.menageId,
        }),
      );
      await this.notificateur.notifierCollecteursDisponibles(demande.quartierId, {
        demandeId,
        quartierNom: (await this.quartiers.nomDuQuartier(demande.quartierId)) ?? '',
        creneau: `${demande.lireCreneau().debut.toISOString()}`,
        quantite: demande.lireQuantiteEstimee(),
      });
    });
  }
}

/** Règle n° 5 — écouteur : la collecte confirmée d'un abonné décompte les collectes restantes. */
export class DecrementerAbonnementSurConfirmation {
  constructor(private readonly abonnements: DepotAbonnements) {}

  sAbonner(bus: BusEvenements): void {
    bus.abonner(TypesEvenement.COLLECTE_CONFIRMEE, async (evenementDomaine) => {
      const type = String(evenementDomaine.donnees.type ?? '');
      const domicileId = String(evenementDomaine.donnees.domicileId ?? '');
      if (type !== 'ABONNEMENT' || !domicileId) {
        return;
      }
      const abonnement = await this.abonnements.actifPourDomicile(domicileId);
      if (abonnement && abonnement.lireCollectesRestantes() > 0) {
        abonnement.consommerCollecte();
        await this.abonnements.enregistrer(abonnement);
      }
    });
  }
}

/** UC-06 — souscrire un abonnement (actif après encaissement). */
export class SouscrireAbonnement {
  constructor(
    private readonly formules: DepotFormules,
    private readonly abonnements: DepotAbonnements,
    private readonly horloge: Horloge,
  ) {}

  async executer(menageId: string, donnees: { formuleId: string; domicileId: string }) {
    const formule = await this.formules.parId(donnees.formuleId);
    if (!formule) {
      throw new Introuvable('Formule');
    }
    const abonnement = Abonnement.souscrire(
      nouvelIdentifiant('abo'),
      menageId,
      donnees.domicileId,
      formule,
      this.horloge.maintenant(),
    );
    await this.abonnements.enregistrer(abonnement);
    // Le règlement s'initie côté présentation (POST /abonnements), l'activation
    // suivra l'événement PAIEMENT_CONFIRME.
    return { abonnement, montant: formule.prix };
  }
}

/** UC-06 — renouveler un abonnement. */
export class RenouvelerAbonnement {
  constructor(private readonly abonnements: DepotAbonnements) {}

  async executer(menageId: string, abonnementId: string) {
    const abonnement = await this.abonnements.parId(abonnementId);
    if (!abonnement || abonnement.menageId !== menageId) {
      throw new Introuvable('Abonnement');
    }
    abonnement.renouveler();
    await this.abonnements.enregistrer(abonnement);
    return { abonnement, montant: abonnement.formule.prix };
  }
}

/** UC-06 — suspendre / supprimer un abonnement. */
export class ModifierAbonnement {
  constructor(private readonly abonnements: DepotAbonnements) {}

  async suspendre(menageId: string, abonnementId: string) {
    const abonnement = await this.exiger(menageId, abonnementId);
    abonnement.suspendre();
    await this.abonnements.enregistrer(abonnement);
    return abonnement;
  }

  async terminer(menageId: string, abonnementId: string) {
    const abonnement = await this.exiger(menageId, abonnementId);
    abonnement.terminer();
    await this.abonnements.enregistrer(abonnement);
    return abonnement;
  }

  private async exiger(menageId: string, abonnementId: string) {
    const abonnement = await this.abonnements.parId(abonnementId);
    if (!abonnement || abonnement.menageId !== menageId) {
      throw new Introuvable('Abonnement');
    }
    return abonnement;
  }
}

/** UC-05 — calendrier de collecte du quartier et signaler sa présence. */
export class ConsulterCalendrier {
  constructor(
    private readonly passages: LecturePassagesDemande,
    private readonly inscriptions: DepotInscriptionsPassage,
  ) {}

  async executer(quartierId: string, menageId?: string) {
    const passages = await this.passages.publiesParQuartier(quartierId);
    const inscriptions = menageId ? await this.inscriptions.parMenage(menageId) : [];
    return passages.map((passage) => ({
      passageId: passage.passageId,
      quartierId,
      date: passage.date.toISOString(),
      plage: passage.plage,
      statut: passage.statut,
      jeSuisInscrit: inscriptions.includes(passage.passageId),
    }));
  }
}

export class SInscrirePassage {
  constructor(private readonly inscriptions: DepotInscriptionsPassage) {}

  async executer(menageId: string, passageId: string) {
    await this.inscriptions.enregistrer(menageId, passageId);
    return { passageId, inscrit: true };
  }
}

/** Catalogue des formules (UC-06). */
export class ConsulterFormules {
  constructor(private readonly formules: DepotFormules) {}

  async executer(): Promise<Formule[]> {
    return this.formules.lister();
  }
}
