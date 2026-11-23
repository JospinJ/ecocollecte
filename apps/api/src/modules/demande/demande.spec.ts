import {
  BusEvenementsEnMemoire,
  Creneau,
  ErreurMetier,
  HorlogeFixe,
  ImpayeBloquant,
  Montant,
  Position,
  QuartierNonDesservi,
  TarifIntrouvable,
  Telephone,
  TropDeDemandesEnAttente,
  TypesEvenement,
  evenement,
} from '@ecocollecte/noyau';
import type { BusEvenements } from '@ecocollecte/noyau';
import { Abonnement, DemandeCollecte, Formule } from './domaine/entites';
import type {
  DepotAbonnements,
  DepotInscriptionsPassage,
  DepotZonesDemandees,
  EcritureDemandes,
  LectureCollectesDemande,
  LectureDemandes,
  LectureImpayes,
  LecturePassagesDemande,
  LectureQuartiersDemande,
  NotificateurDemande,
} from './domaine/ports';
import type { ServiceTarification } from '../paiement/domaine/ports';
import {
  AnnulerDemande,
  ConfirmerAutomatiquement,
  ConfirmerDemande,
  ConsulterCalendrier,
  CreerDemande,
  DecrementerAbonnementSurConfirmation,
  DiffuserSurPaiementConfirme,
  SouscrireAbonnement,
} from './application/cas-utilisation';

/* ------------------------------- doublures ------------------------------- */

class DepotDemandesMemoire implements LectureDemandes, EcritureDemandes {
  demandes: DemandeCollecte[] = [];
  async parId(id: string) {
    return this.demandes.find((d) => d.id === id) ?? null;
  }
  async lister(filtre?: { statut?: string; quartierId?: string; menageId?: string }) {
    return this.demandes.filter(
      (d) =>
        (!filtre?.statut || d.lireStatut() === filtre.statut) &&
        (!filtre?.quartierId || d.quartierId === filtre.quartierId) &&
        (!filtre?.menageId || d.menageId === filtre.menageId),
    );
  }
  async enAttentePonctuelles(menageId: string) {
    return this.demandes.filter(
      (d) => d.menageId === menageId && d.lireStatut() === 'EN_ATTENTE' && d.type === 'PONCTUELLE',
    ).length;
  }
  async enregistrer(demande: DemandeCollecte) {
    this.demandes = [...this.demandes.filter((d) => d.id !== demande.id), demande];
  }
}

class QuartiersMemoire implements LectureQuartiersDemande {
  constructor(
    private quartiers: Array<{ id: string; nom: string; ouvert: boolean; paiementApres: boolean }>,
  ) {}
  async quartierContenant(position: Position) {
    // un seul « quartier » rectangulaire autour de Yaoundé pour les tests
    const dedans = position.latitude > 3.8 && position.latitude < 3.9 && position.longitude > 11.4 && position.longitude < 11.55;
    return dedans ? { id: this.quartiers[0].id, nom: this.quartiers[0].nom, ouvert: this.quartiers[0].ouvert } : null;
  }
  async paiementApresService(quartierId: string) {
    return this.quartiers.find((q) => q.id === quartierId)?.paiementApres ?? false;
  }
  async nomDuQuartier(quartierId: string) {
    return this.quartiers.find((q) => q.id === quartierId)?.nom ?? null;
  }
}

class ZonesMemoire implements DepotZonesDemandees {
  entrees: Array<{ position?: { latitude: number; longitude: number }; quartierId?: string }> = [];
  async enregistrer(entree: { position?: { latitude: number; longitude: number }; quartierId?: string; horodatage: Date }) {
    this.entrees.push(entree);
  }
}

class ImpayesMemoire implements LectureImpayes {
  constructor(private impayes: number[] = []) {}
  async impayesBloquants() {
    return this.impayes.map((montant) => ({ montant }));
  }
}

class TarificationMemoire implements ServiceTarification {
  constructor(private prix = 1500, private version = 3) {}
  async tarifPour() {
    return { prix: this.prix, version: this.version, supplements: [] };
  }
}

class DepotAbonnementsMemoire implements DepotAbonnements {
  abonnements: Abonnement[] = [];
  async enregistrer(abonnement: Abonnement) {
    this.abonnements = [...this.abonnements.filter((a) => a.id !== abonnement.id), abonnement];
  }
  async parId(id: string) {
    return this.abonnements.find((a) => a.id === id) ?? null;
  }
  async parMenage(menageId: string) {
    return this.abonnements.filter((a) => a.menageId === menageId);
  }
  async actifPourDomicile(domicileId: string) {
    return (
      this.abonnements.find(
        (a) => a.domicileId === domicileId && a.lireStatut() === 'ACTIF' && a.lireCollectesRestantes() > 0,
      ) ?? null
    );
  }
}

class CollectesMemoire implements LectureCollectesDemande {
  constructor(private code = '123456', private horodatage = new Date('2026-11-23T08:00:00Z')) {}
  async parDemande() {
    return { codeConfirmation: this.code, confirmee: false, horodatage: this.horodatage };
  }
}

class NotificateurMemoire implements NotificateurDemande {
  appels: string[] = [];
  async notifierCollecteursDisponibles(quartierId: string) {
    this.appels.push(quartierId);
  }
}

function monteeCreer(options?: { paiementApres?: boolean; ouvert?: boolean; impayes?: number[]; prix?: number; abonnementActif?: Abonnement }) {
  const horloge = new HorlogeFixe(new Date('2026-11-23T09:00:00Z'));
  const bus = new BusEvenementsEnMemoire();
  const demandes = new DepotDemandesMemoire();
  const zones = new ZonesMemoire();
  const abonnements = new DepotAbonnementsMemoire();
  if (options?.abonnementActif) {
    abonnements.abonnements.push(options.abonnementActif);
  }
  const quartiers = new QuartiersMemoire([
    { id: 'qua_biyem', nom: 'Biyem-Assi', ouvert: options?.ouvert ?? true, paiementApres: options?.paiementApres ?? false },
  ]);
  const creer = new CreerDemande(
    demandes,
    demandes,
    quartiers,
    new ImpayesMemoire(options?.impayes ?? []),
    new TarificationMemoire(options?.prix ?? 1500),
    abonnements,
    zones,
    bus,
    horloge,
    { maxDemandesSimultanees: 2, delaiMinimalCreneauHeures: 2 },
  );
  return { horloge, bus, demandes, zones, abonnements, quartiers, creer };
}

const menage = { id: 'men_1', telephone: Telephone.creer('690123456') };
const positionDansQuartier = Position.creer(3.848, 11.502, 10);
const positionHorsQuartier = Position.creer(4.9, 13.1, 10);
const creneauTard = { debut: new Date('2026-11-23T14:00:00Z'), fin: new Date('2026-11-23T16:00:00Z') };
const creneauTropTot = { debut: new Date('2026-11-23T09:30:00Z'), fin: new Date('2026-11-23T11:30:00Z') };

/* --------------------------------- tests --------------------------------- */

describe('UC-04 — création d’une demande', () => {
  it('crée une demande payable, montant figé sur la grille en vigueur (règle 11), non diffusée (règle 4)', async () => {
    const m = monteeCreer();
    const publies: string[] = [];
    m.bus.abonner(TypesEvenement.DEMANDE_CREEE, () => {
      publies.push('creee');
    });
    m.bus.abonner(TypesEvenement.DEMANDE_DIFFUSABLE, () => {
      publies.push('diffusable');
    });

    const demande = await m.creer.executer(menage, {
      domicileId: 'dom_1',
      position: positionDansQuartier,
      creneau: creneauTard,
      immediate: false,
      quantiteEstimee: 2,
    });
    expect(demande.type).toBe('PONCTUELLE');
    expect(demande.lireMontant().valeur).toBe(1500);
    expect(demande.grilleVersion).toBe(3);
    expect(demande.estDiffuseeAuxCollecteurs()).toBe(false);
    expect(publies).toEqual(['creee']);
  });

  it('refuse un quartier non ouvert et enregistre la zone demandée (règle 1)', async () => {
    const m = monteeCreer({ ouvert: false });
    await expect(
      m.creer.executer(menage, {
        domicileId: 'dom_1',
        position: positionDansQuartier,
        creneau: creneauTard,
        immediate: false,
        quantiteEstimee: 2,
      }),
    ).rejects.toThrow(QuartierNonDesservi);
    expect(m.zones.entrees.length).toBe(1);
    expect(m.zones.entrees[0].quartierId).toBe('qua_biyem');
  });

  it('enregistre aussi une position hors de tout quartier connu', async () => {
    const m = monteeCreer();
    await expect(
      m.creer.executer(menage, {
        domicileId: 'dom_1',
        position: positionHorsQuartier,
        creneau: creneauTard,
        immediate: false,
        quantiteEstimee: 2,
      }),
    ).rejects.toThrow(QuartierNonDesservi);
    expect(m.zones.entrees.length).toBe(1);
    expect(m.zones.entrees[0].position).toBeDefined();
  });

  it('plafonne à deux demandes ponctuelles simultanées en attente (règle 2)', async () => {
    const m = monteeCreer();
    await m.creer.executer(menage, { domicileId: 'dom_1', position: positionDansQuartier, creneau: creneauTard, immediate: false, quantiteEstimee: 1 });
    await m.creer.executer(menage, { domicileId: 'dom_1', position: positionDansQuartier, creneau: creneauTard, immediate: false, quantiteEstimee: 1 });
    await expect(
      m.creer.executer(menage, { domicileId: 'dom_1', position: positionDansQuartier, creneau: creneauTard, immediate: false, quantiteEstimee: 1 }),
    ).rejects.toThrow(TropDeDemandesEnAttente);
  });

  it('exige un créneau au moins deux heures après l’heure courante, sauf demande immédiate (règle 3)', async () => {
    const m = monteeCreer();
    await expect(
      m.creer.executer(menage, { domicileId: 'dom_1', position: positionDansQuartier, creneau: creneauTropTot, immediate: false, quantiteEstimee: 1 }),
    ).rejects.toThrow(ErreurMetier);
    const immediate = await m.creer.executer(menage, {
      domicileId: 'dom_1',
      position: positionDansQuartier,
      immediate: true,
      quantiteEstimee: 1,
    });
    expect(immediate.immediate).toBe(true);
    expect(immediate.lireCreneau().dureeMinutes()).toBeGreaterThanOrEqual(30);
  });

  it('bloque la création en cas d’impayé', async () => {
    const m = monteeCreer({ impayes: [1500] });
    await expect(
      m.creer.executer(menage, { domicileId: 'dom_1', position: positionDansQuartier, creneau: creneauTard, immediate: false, quantiteEstimee: 1 }),
    ).rejects.toThrow(ImpayeBloquant);
  });

  it('couvre un abonné actif : montant nul, type ABONNEMENT, diffusion immédiate (règles 4 et 5)', async () => {
    const formule = new Formule('for_1', 'HEBDO', 'Hebdomadaire 4 collectes', 'HEBDOMADAIRE', 4, Montant.creer(5000));
    const abonnement = Abonnement.souscrire('abo_1', 'men_1', 'dom_1', formule, new Date('2026-11-20T06:00:00Z'));
    abonnement.activer();
    const m = monteeCreer({ abonnementActif: abonnement });
    const demande = await m.creer.executer(menage, {
      domicileId: 'dom_1',
      position: positionDansQuartier,
      creneau: creneauTard,
      immediate: false,
      quantiteEstimee: 1,
    });
    expect(demande.type).toBe('ABONNEMENT');
    expect(demande.lireMontant().estNul()).toBe(true);
    expect(demande.estDiffuseeAuxCollecteurs()).toBe(true);
  });

  it('diffuse immédiatement lorsque le quartier est en paiement après service (règle 4)', async () => {
    const m = monteeCreer({ paiementApres: true });
    const demande = await m.creer.executer(menage, {
      domicileId: 'dom_1',
      position: positionDansQuartier,
      creneau: creneauTard,
      immediate: false,
      quantiteEstimee: 1,
    });
    expect(demande.estDiffuseeAuxCollecteurs()).toBe(true);
  });

  it('signale l’absence de tarif défini pour le quartier (règle 11)', async () => {
    const m = monteeCreer();
    const sansTarif = new (class implements ServiceTarification {
      async tarifPour() {
        return null;
      }
    })();
    const creer = new CreerDemande(
      m.demandes,
      m.demandes,
      m.quartiers,
      new ImpayesMemoire(),
      sansTarif,
      m.abonnements,
      m.zones,
      m.bus,
      m.horloge,
      { maxDemandesSimultanees: 2, delaiMinimalCreneauHeures: 2 },
    );
    await expect(
      creer.executer(menage, { domicileId: 'dom_1', position: positionDansQuartier, creneau: creneauTard, immediate: false, quantiteEstimee: 1 }),
    ).rejects.toThrow(TarifIntrouvable);
  });
});

describe('Écouteurs du module Demande', () => {
  it('diffuse la demande aux collecteurs après confirmation du paiement (règle 4)', async () => {
    const m = monteeCreer();
    const demande = await m.creer.executer(menage, {
      domicileId: 'dom_1',
      position: positionDansQuartier,
      creneau: creneauTard,
      immediate: false,
      quantiteEstimee: 1,
    });
    const notificateur = new NotificateurMemoire();
    const diffuseur = new DiffuserSurPaiementConfirme(
      m.demandes,
      m.demandes,
      m.quartiers,
      notificateur,
      m.bus,
    );
    diffuseur.sAbonner(m.bus);

    await m.bus.publier(
      evenement(TypesEvenement.PAIEMENT_CONFIRME, { demandeId: demande.id, menageId: menage.id }),
    );
    expect((await m.demandes.parId(demande.id))?.estDiffuseeAuxCollecteurs()).toBe(true);
    expect(notificateur.appels).toContain('qua_biyem');

    // Idempotent : un second événement ne re-notifie pas.
    await m.bus.publier(
      evenement(TypesEvenement.PAIEMENT_CONFIRME, { demandeId: demande.id, menageId: menage.id }),
    );
    expect(notificateur.appels.length).toBe(1);
  });

  it('décompte les collectes restantes de l’abonnement à la confirmation (règle 5)', async () => {
    const formule = new Formule('for_1', 'HEBDO', 'Hebdomadaire 4 collectes', 'HEBDOMADAIRE', 4, Montant.creer(5000));
    const abonnement = Abonnement.souscrire('abo_2', 'men_1', 'dom_1', formule, new Date('2026-11-20T06:00:00Z'));
    abonnement.activer();
    const m = monteeCreer({ abonnementActif: abonnement });
    const decrementeur = new DecrementerAbonnementSurConfirmation(m.abonnements);
    decrementeur.sAbonner(m.bus);

    await m.bus.publier(
      evenement(TypesEvenement.COLLECTE_CONFIRMEE, {
        menageId: menage.id,
        domicileId: 'dom_1',
        type: 'ABONNEMENT',
      }),
    );
    expect((await m.abonnements.parId('abo_2'))?.lireCollectesRestantes()).toBe(3);
  });
});

describe('UC-08 — confirmation et évaluation', () => {
  function demandeRealisee() {
    const horloge = new HorlogeFixe(new Date('2026-11-23T09:00:00Z'));
    const m = monteeCreer();
    const demande = DemandeCollecte.creer({
      id: 'dem_1',
      menageId: menage.id,
      domicileId: 'dom_1',
      quartierId: 'qua_biyem',
      type: 'PONCTUELLE',
      creneau: Creneau.creer(
        new Date('2026-11-23T14:00:00Z'),
        new Date('2026-11-23T16:00:00Z'),
        { maintenant: () => new Date('2026-11-23T09:00:00Z') },
      ),
      immediate: false,
      quantiteEstimee: 2,
      montant: Montant.creer(1500),
      grilleVersion: 3,
      creeLe: new Date('2026-11-23T08:00:00Z'),
    });
    demande.diffuser();
    demande.affecter('col_1');
    demande.demarrer();
    demande.realiser(new Date('2026-11-23T08:00:00Z'));
    m.demandes.enregistrer(demande);
    return { horloge, m, demande };
  }

  it('confirme avec le bon code et publie COLLECTE_CONFIRMEE (points crédités ensuite)', async () => {
    const { horloge, m, demande } = demandeRealisee();
    const confirmations: string[] = [];
    m.bus.abonner(TypesEvenement.COLLECTE_CONFIRMEE, () => {
      confirmations.push('ok');
    });
    const confirmer = new ConfirmerDemande(
      m.demandes,
      m.demandes,
      new CollectesMemoire('123456', new Date('2026-11-23T08:00:00Z')),
      m.bus,
      horloge,
      48,
    );
    await expect(confirmer.executer(menage.id, 'dem_1', '000000')).rejects.toThrow();
    const confirmee = await confirmer.executer(menage.id, 'dem_1', '123456');
    expect(confirmee.lireStatut()).toBe('CONFIRMEE');
    expect(confirmations).toEqual(['ok']);
    // Idempotent : confirmer deux fois ne republie pas.
    await confirmer.executer(menage.id, 'dem_1', '123456');
    expect(confirmations).toEqual(['ok']);
  });

  it('confirme automatiquement au-delà de 24 h sans contestation (règle 8)', async () => {
    const { m, demande } = demandeRealisee();
    const horloge36h = new HorlogeFixe(new Date('2026-11-25T08:00:00Z'));
    const automatique = new ConfirmerAutomatiquement(m.demandes, m.demandes, m.bus, horloge36h, 24);
    const confirmees = await automatique.executer();
    expect(confirmees).toBe(1);
    expect((await m.demandes.parId(demande.id))?.lireStatut()).toBe('CONFIRMEE');

    const horloge12h = new HorlogeFixe(new Date('2026-11-23T20:00:00Z'));
    const m2 = demandeRealisee();
    const automatique12 = new ConfirmerAutomatiquement(m2.m.demandes, m2.m.demandes, m2.m.bus, horloge12h, 24);
    expect(await automatique12.executer()).toBe(0);
  });
});

describe('UC-06 — abonnements', () => {
  it('souscrit en attente puis active sur confirmation du paiement', async () => {
    const horloge = new HorlogeFixe(new Date('2026-11-23T09:00:00Z'));
    const formules = {
      async parId(id: string) {
        return id === 'for_1'
          ? new Formule(id, 'HEBDO', 'Hebdomadaire 4 collectes', 'HEBDOMADAIRE', 4, Montant.creer(5000))
          : null;
      },
      async lister() {
        return [new Formule('for_1', 'HEBDO', 'Hebdomadaire 4 collectes', 'HEBDOMADAIRE', 4, Montant.creer(5000))];
      },
    };
    const abonnements = new DepotAbonnementsMemoire();
    const souscrire = new SouscrireAbonnement(formules, abonnements, horloge);
    const { abonnement, montant } = await souscrire.executer(menage.id, { formuleId: 'for_1', domicileId: 'dom_1' });
    expect(abonnement.lireStatut()).toBe('EN_ATTENTE');
    expect(montant.valeur).toBe(5000);

    // Activation à la confirmation du paiement (écouteur métier).
    const bus = new BusEvenementsEnMemoire();
    bus.abonner(TypesEvenement.PAIEMENT_CONFIRME, async () => {
      abonnement.activer();
      await abonnements.enregistrer(abonnement);
    });
    await bus.publier(
      evenement(TypesEvenement.PAIEMENT_CONFIRME, { abonnementId: abonnement.id, menageId: menage.id }),
    );
    expect((await abonnements.parId(abonnement.id))?.lireStatut()).toBe('ACTIF');
  });
});

describe('UC-05 — calendrier du quartier', () => {
  it('liste les passages publiés et marque les inscriptions du ménage', async () => {
    const passages: LecturePassagesDemande = {
      async publiesParQuartier() {
        return [
          { passageId: 'pas_1', date: new Date('2026-11-24T08:00:00Z'), plage: '07h00-10h00', statut: 'PUBLIE' },
          { passageId: 'pas_2', date: new Date('2026-11-26T08:00:00Z'), plage: '07h00-10h00', statut: 'PUBLIE' },
        ];
      },
    };
    const inscriptions: DepotInscriptionsPassage = {
      async enregistrer() {
        return;
      },
      async parMenage() {
        return ['pas_2'];
      },
    };
    const calendrier = new ConsulterCalendrier(passages, inscriptions);
    const evenements = await calendrier.executer('qua_biyem', menage.id);
    expect(evenements.length).toBe(2);
    expect(evenements.find((e) => e.passageId === 'pas_1')?.jeSuisInscrit).toBe(false);
    expect(evenements.find((e) => e.passageId === 'pas_2')?.jeSuisInscrit).toBe(true);
  });
});

describe('Annulation', () => {
  it('annule une demande en attente et publie DEMANDE_ANNULEE', async () => {
    const m = monteeCreer();
    const demande = await m.creer.executer(menage, {
      domicileId: 'dom_1',
      position: positionDansQuartier,
      creneau: creneauTard,
      immediate: false,
      quantiteEstimee: 1,
    });
    const annulations: string[] = [];
    m.bus.abonner(TypesEvenement.DEMANDE_ANNULEE, () => {
      annulations.push('annulee');
    });
    const annuler = new AnnulerDemande(m.demandes, m.demandes, m.bus);
    await annuler.executer(menage.id, demande.id, 'particulier absent');
    expect((await m.demandes.parId(demande.id))?.lireStatut()).toBe('ANNULEE');
    expect(annulations).toEqual(['annulee']);
  });
});
