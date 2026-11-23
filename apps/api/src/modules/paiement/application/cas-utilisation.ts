import {
  Montant,
  MoyenPaiementIndisponible,
  RecompenseIndisponible,
  Reference,
  SoldePointsInsuffisant,
  TarifIntrouvable,
  Telephone,
  TypesEvenement,
  evenement,
  nouvelIdentifiant,
} from '@ecocollecte/noyau';
import type { BusEvenements, Horloge } from '@ecocollecte/noyau';
import type { EntreeJournal, JournalAudit } from '../../../transverses/audit/domaine/ports';
import { CompteRecompense, GrilleTarifaire, Paiement, Tarif } from '../domaine/entites';
import type { Recompense, StatutPaiement } from '../domaine/entites';
import type {
  BaremePoints,
  DepotComptesPoints,
  DepotGrilles,
  DepotOperationsPoints,
  DepotRecompenses,
  EcriturePaiements,
  LecturePaiements,
  PasserellePaiement,
  PasserelleRemboursable,
} from '../domaine/ports';
import { estRemboursable } from '../domaine/ports';

/* ---------------------------------------------------------------------------
 * UC-09 à UC-11 — encaissement, réconciliation (rappel opérateur), remboursement,
 * grille tarifaire versionnée, points et récompenses.
 * ------------------------------------------------------------------------- */

/**
 * Service d'encaissement OUVERT À L'EXTENSION : les passerelles sont injectées
 * dans une liste ; prendre en charge un nouvel opérateur revient à écrire une
 * classe qui implémente l'interface et à l'ajouter à la liste. Aucune ligne de
 * ce service n'est modifiée (principe ouvert/fermé, démonstration du dossier
 * de conception, chapitre 5).
 */
export class ServiceEncaissement {
  private readonly passerelles = new Map<string, PasserellePaiement>();

  constructor(passerelles: PasserellePaiement[]) {
    for (const passerelle of passerelles) {
      this.passerelles.set(passerelle.moyen(), passerelle);
    }
  }

  moyensDisponibles(): string[] {
    return [...this.passerelles.keys()];
  }

  async encaisser(montant: Montant, telephone: Telephone, moyen: string) {
    const passerelle = this.passerelles.get(moyen);
    if (!passerelle) {
      throw new MoyenPaiementIndisponible(moyen);
    }
    const transaction = await passerelle.initier(montant, telephone);
    return { passerelle, transaction };
  }

  passerelleDe(moyen: string): PasserellePaiement {
    const passerelle = this.passerelles.get(moyen);
    if (!passerelle) {
      throw new MoyenPaiementIndisponible(moyen);
    }
    return passerelle;
  }
}

/** UC-09 — initier le paiement d'une demande payable à l'unité. */
export class EncaisserDemande {
  constructor(
    private readonly encaissement: ServiceEncaissement,
    private readonly paiements: EcriturePaiements,
    private readonly bus: BusEvenements,
    private readonly horloge: Horloge,
  ) {}

  async executer(
    menage: { id: string; telephone: Telephone },
    demande: { id: string; montant: Montant },
    moyen: string,
  ) {
    if (demande.montant.estNul()) {
      throw new Error('une demande déjà couverte par un abonnement n’a rien à encaisser');
    }
    const { transaction } = await this.encaissement.encaisser(
      demande.montant,
      menage.telephone,
      moyen,
    );
    const paiement = Paiement.initie(
      nouvelIdentifiant('pai'),
      menage.id,
      demande.id,
      null,
      demande.montant,
      moyen as 'MOMO' | 'ORANGE_MONEY' | 'ESPECES' | 'POINTS',
      Reference.creer(transaction.reference),
      this.horloge.maintenant(),
    );
    paiement.lancer();
    await this.paiements.enregistrer(paiement);
    // Espèces : la transaction est déjà constatée (CONFIRME) — aucun rappel
    // d'opérateur n'existera, la confirmation part donc d'ici.
    if (transaction.statut === 'CONFIRME') {
      paiement.confirmer(this.horloge.maintenant());
      await this.paiements.enregistrer(paiement);
      await this.bus.publier(
        evenement(TypesEvenement.PAIEMENT_CONFIRME, {
          paiementId: paiement.id,
          demandeId: paiement.demandeId,
          menageId: paiement.menageId,
          montant: paiement.montant.valeur,
        }),
      );
    }
    return paiement;
  }
}

/** UC-09 — payer un abonnement (même mécanique, cible différente). */
export class PayerAbonnement {
  constructor(
    private readonly encaissement: ServiceEncaissement,
    private readonly paiements: EcriturePaiements,
    private readonly bus: BusEvenements,
    private readonly horloge: Horloge,
  ) {}

  async executer(
    menage: { id: string; telephone: Telephone },
    abonnement: { id: string; montant: Montant },
    moyen: string,
  ) {
    const { transaction } = await this.encaissement.encaisser(
      abonnement.montant,
      menage.telephone,
      moyen,
    );
    const paiement = Paiement.initie(
      nouvelIdentifiant('pai'),
      menage.id,
      null,
      abonnement.id,
      abonnement.montant,
      moyen as 'MOMO' | 'ORANGE_MONEY' | 'ESPECES' | 'POINTS',
      Reference.creer(transaction.reference),
      this.horloge.maintenant(),
    );
    paiement.lancer();
    await this.paiements.enregistrer(paiement);
    if (transaction.statut === 'CONFIRME') {
      paiement.confirmer(this.horloge.maintenant());
      await this.paiements.enregistrer(paiement);
      await this.bus.publier(
        evenement(TypesEvenement.PAIEMENT_CONFIRME, {
          paiementId: paiement.id,
          abonnementId: paiement.abonnementId,
          menageId: paiement.menageId,
          montant: paiement.montant.valeur,
        }),
      );
    }
    return paiement;
  }
}

/** Résultat d'une réconciliation : idempotent, jamais muet sur une anomalie. */
export interface ResultatReconciliation {
  paiementId: string;
  statut: StatutPaiement;
  ignore: null | 'DOUBLON' | 'PAIEMENT_INCONNU';
}

/**
 * UC-09 (rappel opérateur) — réconcilie un webhook exactement comme avec un
 * opérateur réel. Idempotent : un rappel CONFIRME rejoué (scénario « double
 * débit » de la simulation) est détecté et ignoré sans recréer quoi que ce soit.
 */
export class ReconcilierRappel {
  constructor(
    private readonly lecture: LecturePaiements,
    private readonly paiements: EcriturePaiements,
    private readonly bus: BusEvenements,
    private readonly horloge: Horloge,
  ) {}

  async executer(rappel: { reference: string; statut: StatutPaiement; details?: Record<string, unknown> }): Promise<ResultatReconciliation> {
    const paiement = await this.lecture.parReference(rappel.reference);
    if (!paiement) {
      return { paiementId: '', statut: rappel.statut, ignore: 'PAIEMENT_INCONNU' };
    }
    if (rappel.statut === 'CONFIRME' && paiement.lireStatut() === 'CONFIRME') {
      return { paiementId: paiement.id, statut: 'CONFIRME', ignore: 'DOUBLON' };
    }
    if (rappel.statut === 'CONFIRME') {
      paiement.confirmer(this.horloge.maintenant());
      await this.paiements.enregistrer(paiement);
      await this.bus.publier(
        evenement(TypesEvenement.PAIEMENT_CONFIRME, {
          paiementId: paiement.id,
          demandeId: paiement.demandeId,
          abonnementId: paiement.abonnementId,
          menageId: paiement.menageId,
          montant: paiement.montant.valeur,
        }),
      );
      return { paiementId: paiement.id, statut: 'CONFIRME', ignore: null };
    }
    if (rappel.statut === 'ECHOUE') {
      paiement.echouer();
      await this.paiements.enregistrer(paiement);
      await this.bus.publier(
        evenement(TypesEvenement.PAIEMENT_ECHOUE, {
          paiementId: paiement.id,
          demandeId: paiement.demandeId,
          details: rappel.details ?? {},
        }),
      );
      return { paiementId: paiement.id, statut: 'ECHOUE', ignore: null };
    }
    return { paiementId: paiement.id, statut: paiement.lireStatut(), ignore: null };
  }
}

/**
 * Relance de réconciliation : interrogent les passerelles sur les paiements
 * EN_COURS trop anciens (opérateur muet — scénario « délai d’attente »).
 */
export class ReleverPasserelles {
  constructor(
    private readonly lecture: LecturePaiements,
    private readonly encaissement: ServiceEncaissement,
    private readonly reconciliation: ReconcilierRappel,
    private readonly horloge: Horloge,
    private readonly delaiMaximumMs = 2 * 60_000,
  ) {}

  async executer(): Promise<Array<{ paiementId: string; statut: StatutPaiement }>> {
    const maintenant = this.horloge.maintenant();
    const releves: Array<{ paiementId: string; statut: StatutPaiement }> = [];
    for (const paiement of await this.lecture.parStatut('EN_COURS')) {
      if (maintenant.getTime() - paiement.horodatage.getTime() < this.delaiMaximumMs) {
        continue;
      }
      const passerelle = this.encaissement.passerelleDe(paiement.moyen);
      const statut = await passerelle.statut(paiement.reference);
      const resultat = await this.reconciliation.executer({
        reference: paiement.reference.valeur,
        statut: statut === 'CONFIRME' ? 'CONFIRME' : statut === 'ECHOUE' ? 'ECHOUE' : 'EN_COURS',
      });
      releves.push({ paiementId: paiement.id, statut: resultat.statut });
    }
    return releves;
  }
}

/** Remboursement — teste la CAPACITÉ, jamais la classe concrète (Liskov). */
export class RembourserPaiement {
  constructor(
    private readonly lecture: LecturePaiements,
    private readonly paiements: EcriturePaiements,
    private readonly encaissement: ServiceEncaissement,
    private readonly horloge: Horloge,
  ) {}

  async executer(paiementId: string): Promise<{ mode: 'passerelle' | 'manuel'; referenceAvoir?: string }> {
    const paiement = await this.lecture.parId(paiementId);
    if (!paiement) {
      return { mode: 'manuel' };
    }
    const passerelle = this.encaissement.passerelleDe(paiement.moyen);
    if (estRemboursable(passerelle)) {
      const avoir = await passerelle.rembourser(paiement.reference);
      paiement.rembourser();
      await this.paiements.enregistrer(paiement);
      return { mode: 'passerelle', referenceAvoir: avoir.referenceAvoir };
    }
    // Pas de capacité de remboursement : avoir manuel, tracé par l'opérateur.
    paiement.rembourser();
    await this.paiements.enregistrer(paiement);
    return { mode: 'manuel' };
  }
}

/** UC-10 — créditer des points. Toute variation passe par une OperationPoints. */
export class CrediterPoints {
  constructor(
    private readonly comptes: DepotComptesPoints,
    private readonly operations: DepotOperationsPoints,
    private readonly bus: BusEvenements,
    private readonly horloge: Horloge,
  ) {}

  async executer(menageId: string, points: number, motif: string) {
    let compte = await this.comptes.parMenage(menageId);
    if (!compte) {
      compte = CompteRecompense.ouvrir(menageId);
      await this.comptes.enregistrer(compte);
    }
    const operation = compte.crediter(nouvelIdentifiant('pts'), points, motif, this.horloge.maintenant());
    await this.comptes.enregistrer(compte);
    await this.operations.enregistrer(operation);
    await this.bus.publier(
      evenement(TypesEvenement.POINTS_CREDITES, { menageId, points, motif }),
    );
    return operation;
  }
}

/** UC-10 (retrait) — débiter des points (annulation après coup, récompense). */
export class DebiterPoints {
  constructor(
    private readonly comptes: DepotComptesPoints,
    private readonly operations: DepotOperationsPoints,
    private readonly bus: BusEvenements,
    private readonly horloge: Horloge,
  ) {}

  async executer(menageId: string, points: number, motif: string) {
    const compte = await this.comptes.parMenage(menageId);
    if (!compte) {
      throw new SoldePointsInsuffisant(points, 0);
    }
    if (compte.lireSolde() < points) {
      throw new SoldePointsInsuffisant(points, compte.lireSolde());
    }
    const operation = compte.debiter(nouvelIdentifiant('pts'), points, motif, this.horloge.maintenant());
    await this.comptes.enregistrer(compte);
    await this.operations.enregistrer(operation);
    await this.bus.publier(
      evenement(TypesEvenement.POINTS_DEBITES, { menageId, points, motif }),
    );
    return operation;
  }
}

/**
 * Écouteur : crédite les points à la CONFIRMATION d'une collecte, jamais avant
 * (règle n° 9). S'abonne à COLLECTE_CONFIRMEE sans connaître le module Collecte.
 */
export class CrediterPointsSurConfirmation {
  constructor(private readonly crediter: CrediterPoints, private readonly bareme: BaremePoints) {}

  sAbonner(bus: BusEvenements): void {
    bus.abonner(TypesEvenement.COLLECTE_CONFIRMEE, async (evenementDomaine) => {
      const menageId = String(evenementDomaine.donnees.menageId ?? '');
      if (!menageId) {
        return;
      }
      await this.crediter.executer(menageId, await this.bareme.pointsParCollecte(), 'Collecte confirmée');
    });
  }
}

/** Écouteur : débite les points d'une collecte annulée après coup (règle n° 10). */
export class DebiterPointsSurAnnulation {
  constructor(private readonly debiter: DebiterPoints, private readonly bareme: BaremePoints) {}

  sAbonner(bus: BusEvenements): void {
    bus.abonner(TypesEvenement.COLLECTE_ANNULEE_APRES_COUP, async (evenementDomaine) => {
      const menageId = String(evenementDomaine.donnees.menageId ?? '');
      const points = Number(evenementDomaine.donnees.points ?? 0);
      if (!menageId || points <= 0) {
        return;
      }
      await this.debiter.executer(menageId, points, 'Collecte annulée après réclamation fondée');
    });
  }
}

/** UC-11 — utiliser une récompense contre des points. */
export class UtiliserRecompense {
  constructor(
    private readonly recompenses: DepotRecompenses,
    private readonly comptes: DepotComptesPoints,
    private readonly debiter: DebiterPoints,
    private readonly horloge: Horloge,
  ) {}

  async executer(menageId: string, code: string) {
    const recompense = await this.recompenses.parCode(code);
    if (!recompense || !recompense.estDisponible()) {
      throw new RecompenseIndisponible(code);
    }
    recompense.decrementerStock();
    await this.recompenses.enregistrer(recompense);
    await this.debiter.executer(menageId, recompense.coutPoints, `Récompense « ${recompense.libelle} »`);
    return { code: recompense.code, libelle: recompense.libelle, points: recompense.coutPoints };
  }
}

/** UC-10 — historique des points d'un ménage. */
export class ConsulterHistoriquePoints {
  constructor(private readonly operations: DepotOperationsPoints) {}

  async executer(menageId: string) {
    return this.operations.historique(menageId);
  }
}

/** UC-19 — créer une NOUVELLE VERSION de la grille tarifaire (jamais modifier, règle n° 11). */
export class CreerVersionGrille {
  constructor(
    private readonly grilles: DepotGrilles,
    private readonly journal: JournalAudit,
    private readonly horloge: Horloge,
  ) {}

  async executer(
    acteur: { id: string; nom: string },
    tarifs: Array<{ quartierId: string; typeService: 'PONCTUELLE' | 'ABONNEMENT'; prix: number; supplements?: Array<{ libelle: string; prix: number }> }>,
  ) {
    const active = await this.grilles.active();
    const version = (active?.version ?? 0) + 1;
    const entreeJournal: EntreeJournal = {
      acteurId: acteur.id,
      acteurNom: acteur.nom,
      action: 'TARIF_VERSION',
      cible: `grille#${version}`,
      valeurAvant: active
        ? JSON.stringify(active.tarifs.map((t) => ({ q: t.quartierId, p: t.prix.valeur })))
        : undefined,
      valeurApres: JSON.stringify(tarifs),
      horodatage: this.horloge.maintenant(),
    };
    if (active) {
      active.archiver();
      await this.grilles.enregistrer(active);
    }
    const nouvelle = GrilleTarifaire.creer(
      version,
      this.horloge.maintenant(),
      tarifs.map(
        (t) =>
          new Tarif(
            t.quartierId,
            t.typeService,
            Montant.creer(t.prix),
            (t.supplements ?? []).map((s) => ({ libelle: s.libelle, prix: Montant.creer(s.prix) })),
          ),
      ),
    );
    await this.grilles.enregistrer(nouvelle);
    await this.journal.journaliser(entreeJournal);
    return nouvelle;
  }
}

/** Consultation de la grille active (tarif pour un quartier et un type). */
export class ConsulterGrille {
  constructor(private readonly grilles: DepotGrilles) {}

  async tarifPour(quartierId: string, typeService: 'PONCTUELLE' | 'ABONNEMENT') {
    const grille = await this.grilles.active();
    const tarif = grille?.tarifPour(quartierId, typeService) ?? null;
    if (!tarif) {
      return null;
    }
    return {
      prix: tarif.prix.valeur,
      version: grille?.version ?? 0,
      supplements: tarif.supplements.map((s) => ({ libelle: s.libelle, prix: s.prix.valeur })),
    };
  }

  async exigerTarif(quartierId: string, typeService: 'PONCTUELLE' | 'ABONNEMENT') {
    const tarif = await this.tarifPour(quartierId, typeService);
    if (!tarif) {
      throw new TarifIntrouvable(quartierId, typeService);
    }
    return tarif;
  }
}
