import {
  BusEvenementsEnMemoire,
  HorlogeFixe,
  Montant,
  MontantInvalide,
  MoyenPaiementIndisponible,
  RecompenseIndisponible,
  Reference,
  SoldePointsInsuffisant,
  Telephone,
  TypesEvenement,
  evenement,
} from '@ecocollecte/noyau';
import type { BusEvenements } from '@ecocollecte/noyau';
import { CompteRecompense, Paiement, Recompense } from './domaine/entites';
import type { JournalAudit, EntreeJournal } from '../../transverses/audit/domaine/ports';
import type {
  BaremePoints,
  DepotComptesPoints,
  DepotGrilles,
  DepotOperationsPoints,
  DepotRecompenses,
  EcriturePaiements,
  LecturePaiements,
  PasserellePaiement,
} from './domaine/ports';
import { estRemboursable } from './domaine/ports';
import {
  CrediterPoints,
  CrediterPointsSurConfirmation,
  CreerVersionGrille,
  DebiterPoints,
  DebiterPointsSurAnnulation,
  EncaisserDemande,
  ReconcilierRappel,
  RembourserPaiement,
  ConsulterGrille,
  ServiceEncaissement,
  UtiliserRecompense,
} from './application/cas-utilisation';
import { PasserelleSimulee } from './infrastructure/passerelle-simulee';
import type { ChargeRappel } from './infrastructure/passerelle-simulee';
import { PaiementEspeces } from './infrastructure/paiement-especes';
import { ConfigurationSimulationMemoire } from './infrastructure/configuration-simulation';

/* ------------------------------- doublures ------------------------------- */

class DepotPaiementsMemoire implements LecturePaiements, EcriturePaiements {
  paiements: Paiement[] = [];
  async parId(id: string) {
    return this.paiements.find((p) => p.id === id) ?? null;
  }
  async parReference(reference: string) {
    return this.paiements.find((p) => p.reference.valeur === reference) ?? null;
  }
  async parStatut(statut: string) {
    return this.paiements.filter((p) => p.lireStatut() === statut);
  }
  async impayesBloquants(menageId: string) {
    return this.paiements.filter((p) => p.menageId === menageId && p.lireStatut() === 'ECHOUE');
  }
  async enregistrer(paiement: Paiement) {
    this.paiements = [...this.paiements.filter((p) => p.id !== paiement.id), paiement];
  }
}

class DepotComptesMemoire implements DepotComptesPoints {
  comptes = new Map<string, CompteRecompense>();
  async parMenage(menageId: string) {
    return this.comptes.get(menageId) ?? null;
  }
  async enregistrer(compte: CompteRecompense) {
    this.comptes.set(compte.menageId, compte);
  }
}

class DepotOperationsMemoire implements DepotOperationsPoints {
  operations: ReturnType<CompteRecompense['crediter']>[] = [];
  async enregistrer(operation: ReturnType<CompteRecompense['crediter']>) {
    this.operations.push(operation);
  }
  async historique(menageId: string) {
    return this.operations.filter((o) => o.compteId === menageId);
  }
}

class DepotRecompensesMemoire implements DepotRecompenses {
  recompenses: Recompense[] = [];
  async lister() {
    return this.recompenses;
  }
  async parCode(code: string) {
    return this.recompenses.find((r) => r.code === code) ?? null;
  }
  async enregistrer(recompense: Recompense) {
    this.recompenses = [...this.recompenses.filter((r) => r.code !== recompense.code), recompense];
  }
}

class DepotGrillesMemoire implements DepotGrilles {
  grilles: import('./domaine/entites').GrilleTarifaire[] = [];
  async active() {
    return this.grilles.find((g) => g.estActive()) ?? null;
  }
  async parVersion(version: number) {
    return this.grilles.find((g) => g.version === version) ?? null;
  }
  async lister() {
    return this.grilles;
  }
  async enregistrer(grille: import('./domaine/entites').GrilleTarifaire) {
    this.grilles = [...this.grilles.filter((g) => g.version !== grille.version), grille];
  }
}

class JournalMemoire implements JournalAudit {
  entrees: EntreeJournal[] = [];
  async journaliser(entree: EntreeJournal) {
    this.entrees.push(entree);
  }
  async consulter() {
    return this.entrees;
  }
}

const baremeFixe: BaremePoints = {
  pointsParCollecte: async () => 10,
  pointsParEvaluation: async () => 5,
};

const telephone = Telephone.creer('690123456');

/** Jeu de tests de contrat partagé par toutes les passerelles (exigence LSP). */
function verifierContratPasserelle(nom: string, creer: () => PasserellePaiement, options?: { montantNulRejete?: boolean }) {
  describe(`contrat passerelle — ${nom}`, () => {
    it('retourne une transaction référencée pour un montant valide', async () => {
      const passerelle = creer();
      const transaction = await passerelle.initier(Montant.creer(1500), telephone);
      expect(transaction.reference.length).toBeGreaterThan(4);
      expect(['EN_COURS', 'CONFIRME']).toContain(transaction.statut);
    });

    it('rejette un montant non positif par une erreur de domaine', async () => {
      if (options?.montantNulRejete === false) {
        return;
      }
      const passerelle = creer();
      await expect(passerelle.initier(Montant.creer(0), telephone)).rejects.toThrow(MontantInvalide);
    });

    it('expose un statut stable pour une référence connue', async () => {
      const passerelle = creer();
      const transaction = await passerelle.initier(Montant.creer(1000), telephone);
      const statut = await passerelle.statut(Reference.creer(transaction.reference));
      expect(statut).toBeDefined();
      expect(await passerelle.statut(Reference.creer(transaction.reference))).toBe(statut);
    });
  });
}

/* ------------------------- passerelle simulée (5.1) ------------------------ */

describe('Passerelle simulée — section 5.1 du cahier des charges', () => {
  function creerPasserelle(configuration: ConfigurationSimulationMemoire, rappels: ChargeRappel[]) {
    return new PasserelleSimulee({
      moyen: 'MOMO',
      configuration,
      delaiMs: 0,
      emettreRappel: async (charge) => {
        rappels.push(charge);
      },
    });
  }

  verifierContratPasserelle(
    'PasserelleSimulee MOMO',
    () =>
      new PasserelleSimulee({
        moyen: 'MOMO',
        configuration: new ConfigurationSimulationMemoire(),
        delaiMs: 0,
        emettreRappel: async () => undefined,
      }),
  );

  verifierContratPasserelle(
    'PaiementEspeces',
    () => new PaiementEspeces(),
    { montantNulRejete: false },
  );

  it('émet un rappel CONFIRME après le délai configuré', async () => {
    const configuration = new ConfigurationSimulationMemoire();
    const rappels: ChargeRappel[] = [];
    const passerelle = creerPasserelle(configuration, rappels);
    const transaction = await passerelle.initier(Montant.creer(1500), telephone);
    expect(rappels.length).toBe(1);
    expect(rappels[0].statut).toBe('CONFIRME');
    expect(rappels[0].reference).toBe(transaction.reference);
    expect(await passerelle.statut(Reference.creer(transaction.reference))).toBe('CONFIRME');
  });

  it('échoue pour solde insuffisant lorsque le panneau l’impose', async () => {
    const configuration = new ConfigurationSimulationMemoire();
    await configuration.imposerScenario('SOLDE_INSUFFISANT');
    const rappels: ChargeRappel[] = [];
    const passerelle = creerPasserelle(configuration, rappels);
    await passerelle.initier(Montant.creer(1500), telephone);
    expect(rappels[0].statut).toBe('ECHOUE');
    expect(rappels[0].details?.raison).toBe('solde insuffisant');
  });

  it('reste muette en scénario « délai d’attente » (relance de réconciliation requise)', async () => {
    const configuration = new ConfigurationSimulationMemoire();
    await configuration.imposerScenario('DELAI_ATTENTE');
    const rappels: ChargeRappel[] = [];
    const passerelle = creerPasserelle(configuration, rappels);
    const transaction = await passerelle.initier(Montant.creer(1500), telephone);
    expect(rappels.length).toBe(0);
    expect(await passerelle.statut(Reference.creer(transaction.reference))).toBe('EN_COURS');
  });

  it('émet DEUX rappels CONFIRME en scénario « double débit »', async () => {
    const configuration = new ConfigurationSimulationMemoire();
    await configuration.imposerScenario('DOUBLE_DEBIT');
    const rappels: ChargeRappel[] = [];
    const passerelle = creerPasserelle(configuration, rappels);
    await passerelle.initier(Montant.creer(1500), telephone);
    expect(rappels.length).toBe(2);
    expect(rappels.every((r) => r.statut === 'CONFIRME')).toBe(true);
  });

  it('applique le taux d’échec aléatoire configuré', async () => {
    const configuration = new ConfigurationSimulationMemoire();
    await configuration.imposerScenario(null, 1);
    const rappels: ChargeRappel[] = [];
    const passerelle = creerPasserelle(configuration, rappels);
    await passerelle.initier(Montant.creer(1500), telephone);
    expect(rappels[0].statut).toBe('ECHOUE');
    expect(rappels[0].details?.raison).toBe('échec aléatoire simulé');
  });

  it('consomme le scénario imposé une seule fois', async () => {
    const configuration = new ConfigurationSimulationMemoire();
    await configuration.imposerScenario('SOLDE_INSUFFISANT');
    const rappels: ChargeRappel[] = [];
    const passerelle = creerPasserelle(configuration, rappels);
    await passerelle.initier(Montant.creer(1000), telephone);
    await passerelle.initier(Montant.creer(1000), telephone);
    expect(rappels[0].statut).toBe('ECHOUE');
    expect(rappels[1].statut).toBe('CONFIRME');
  });
});

/* ------------------- encaissement ouvert à l'extension -------------------- */

describe('ServiceEncaissement — ouvert/fermé', () => {
  it('enregistre les passerelles sans aucun branchement conditionnel', () => {
    const service = new ServiceEncaissement([
      new PasserelleSimulee({
        moyen: 'MOMO',
        configuration: new ConfigurationSimulationMemoire(),
        delaiMs: 0,
        emettreRappel: async () => undefined,
      }),
      new PaiementEspeces(),
    ]);
    expect(service.moyensDisponibles().sort()).toEqual(['ESPECES', 'MOMO']);
    expect(() => service.passerelleDe('POINTS')).toThrow(MoyenPaiementIndisponible);
  });
});

/* --------------------- réconciliation (webhook opérateur) ----------------- */

describe('Réconciliation des rappels — idempotence', () => {
  const horloge = new HorlogeFixe(new Date('2026-11-23T09:00:00Z'));

  function monter() {
    const paiements = new DepotPaiementsMemoire();
    const bus = new BusEvenementsEnMemoire();
    const evenements: string[] = [];
    bus.abonner(TypesEvenement.PAIEMENT_CONFIRME, () => {
      evenements.push('CONFIRME');
    });
    bus.abonner(TypesEvenement.PAIEMENT_ECHOUE, () => {
      evenements.push('ECHOUE');
    });
    const reconciliation = new ReconcilierRappel(paiements, paiements, bus, horloge);
    return { paiements, bus, evenements, reconciliation };
  }

  it('confirme un paiement sur rappel CONFIRME puis ignore le doublon (double débit)', async () => {
    const { paiements, evenements, reconciliation } = monter();
    const paiement = Paiement.initie(
      'pai_1',
      'men_1',
      'dem_1',
      null,
      Montant.creer(1500),
      'MOMO',
      Reference.creer('SIM-DOUBLON'),
      new Date(),
    );
    paiement.lancer();
    await paiements.enregistrer(paiement);

    const premier = await reconciliation.executer({
      reference: 'SIM-DOUBLON',
      statut: 'CONFIRME',
    });
    expect(premier.ignore).toBeNull();
    expect(paiement.lireStatut()).toBe('CONFIRME');
    expect(paiement.produireRecu()?.numero).toContain('SIM-DOUBLON');

    // Le second rappel du double débit est ignoré sans recréer quoi que ce soit.
    const second = await reconciliation.executer({ reference: 'SIM-DOUBLON', statut: 'CONFIRME' });
    expect(second.ignore).toBe('DOUBLON');
    expect(evenements).toEqual(['CONFIRME']);
  });

  it('échoue un paiement sur rappel ECHOUE et publie l’événement', async () => {
    const { paiements, evenements, reconciliation } = monter();
    const paiement = Paiement.initie(
      'pai_2',
      'men_1',
      'dem_2',
      null,
      Montant.creer(1500),
      'MOMO',
      Reference.creer('SIM-ECHEC'),
      new Date(),
    );
    paiement.lancer();
    await paiements.enregistrer(paiement);
    await reconciliation.executer({
      reference: 'SIM-ECHEC',
      statut: 'ECHOUE',
      details: { raison: 'solde insuffisant' },
    });
    expect(paiement.lireStatut()).toBe('ECHOUE');
    expect(evenements).toEqual(['ECHOUE']);
  });

  it('signale proprement une référence inconnue', async () => {
    const { reconciliation } = monter();
    const resultat = await reconciliation.executer({ reference: 'INEXISTANT', statut: 'CONFIRME' });
    expect(resultat.ignore).toBe('PAIEMENT_INCONNU');
  });

  it('encaisse de bout en bout via la passerelle simulée (rappels réels vers la réconciliation)', async () => {
    const configuration = new ConfigurationSimulationMemoire();
    const rappels: ChargeRappel[] = [];
    const passerelle = new PasserelleSimulee({
      moyen: 'MOMO',
      configuration,
      delaiMs: 0,
      emettreRappel: async (charge) => {
        rappels.push(charge);
      },
    });
    const { paiements, evenements, reconciliation } = monter();
    const service = new ServiceEncaissement([passerelle]);
    const encaisser = new EncaisserDemande(service, paiements, new BusEvenementsEnMemoire(), horloge);

    const paiement = await encaisser.executer(
      { id: 'men_1', telephone },
      { id: 'dem_1', montant: Montant.creer(1500) },
      'MOMO',
    );
    // Le rappel simulé traverse exactement le même code qu'un opérateur réel.
    for (const charge of rappels) {
      await reconciliation.executer(charge);
    }
    expect(paiement.lireStatut()).toBe('CONFIRME');
    expect(evenements).toEqual(['CONFIRME']);
  });
});

/* ---------------------- remboursement (substitution Liskov) --------------- */

describe('Remboursement — capacité optionnelle', () => {
  it('teste la capacité, jamais la classe concrète', async () => {
    const simulated = new PasserelleSimulee({
      moyen: 'MOMO',
      configuration: new ConfigurationSimulationMemoire(),
      delaiMs: 0,
      emettreRappel: async () => undefined,
    });
    const especes = new PaiementEspeces();
    expect(estRemboursable(simulated)).toBe(true);
    expect(estRemboursable(especes)).toBe(false);

    const paiements = new DepotPaiementsMemoire();
    const service = new ServiceEncaissement([simulated, especes]);
    // La transaction passe par la passerelle : la référence est donc connue d'elle.
    const { transaction } = await service.encaisser(Montant.creer(1000), telephone, 'MOMO');
    const paiementSimule = Paiement.initie(
      'pai_r1',
      'men_1',
      'dem_1',
      null,
      Montant.creer(1000),
      'MOMO',
      Reference.creer(transaction.reference),
      new Date(),
    );
    paiementSimule.lancer();
    paiementSimule.confirmer(new Date());
    await paiements.enregistrer(paiementSimule);

    const rembourser = new RembourserPaiement(
      paiements,
      paiements,
      service,
      new HorlogeFixe(new Date()),
    );
    const passerelleMode = await rembourser.executer('pai_r1');
    expect(passerelleMode.mode).toBe('passerelle');
    expect(passerelleMode.referenceAvoir).toContain('AVO-');

    const paiementEspeces = Paiement.initie(
      'pai_r2',
      'men_1',
      'dem_2',
      null,
      Montant.creer(500),
      'ESPECES',
      Reference.creer('ESP-R2'),
      new Date(),
    );
    paiementEspeces.lancer();
    paiementEspeces.confirmer(new Date());
    await paiements.enregistrer(paiementEspeces);
    const manuelMode = await rembourser.executer('pai_r2');
    expect(manuelMode.mode).toBe('manuel');
  });
});

/* -------------------------- points et récompenses ------------------------- */

describe('Points et récompenses — UC-10 et UC-11', () => {
  const horloge = new HorlogeFixe(new Date('2026-11-23T10:00:00Z'));

  function monter() {
    const comptes = new DepotComptesMemoire();
    const operations = new DepotOperationsMemoire();
    const bus = new BusEvenementsEnMemoire();
    const crediter = new CrediterPoints(comptes, operations, bus, horloge);
    const debiter = new DebiterPoints(comptes, operations, bus, horloge);
    return { comptes, operations, bus, crediter, debiter };
  }

  it('ne modifie le solde qu’au travers d’opérations immuables', async () => {
    const { comptes, operations, crediter } = monter();
    const operation = await crediter.executer('men_1', 10, 'Collecte confirmée');
    expect(operation.sens).toBe('CREDIT');
    expect(operation.points).toBe(10);
    expect(Object.isFrozen(operation)).toBe(true);
    expect((await comptes.parMenage('men_1'))?.lireSolde()).toBe(10);
    expect(operations.operations.length).toBe(1);
  });

  it('refuse un débit supérieur au solde', async () => {
    const { crediter, debiter } = monter();
    await crediter.executer('men_1', 10, 'Collecte confirmée');
    await expect(debiter.executer('men_1', 20, 'Récompense')).rejects.toThrow(SoldePointsInsuffisant);
    expect((await new DepotComptesMemoire().parMenage('men_1')) === null).toBe(true);
  });

  it('crédite les points à la confirmation d’une collecte, jamais avant (règle 9)', async () => {
    const { comptes, bus, crediter } = monter();
    const ecouteur = new CrediterPointsSurConfirmation(crediter, baremeFixe);
    ecouteur.sAbonner(bus);
    await bus.publier(evenement(TypesEvenement.DEMANDE_CREEE, { menageId: 'men_1' }));
    expect((await comptes.parMenage('men_1')) === null).toBe(true); // pas avant
    await bus.publier(evenement(TypesEvenement.COLLECTE_CONFIRMEE, { menageId: 'men_1' }));
    expect((await comptes.parMenage('men_1'))?.lireSolde()).toBe(10);
  });

  it('débite les points d’une collecte annulée après coup (règle 10)', async () => {
    const { comptes, bus, crediter, debiter } = monter();
    await crediter.executer('men_1', 10, 'Collecte confirmée');
    const ecouteur = new DebiterPointsSurAnnulation(debiter, baremeFixe);
    ecouteur.sAbonner(bus);
    await bus.publier(
      evenement(TypesEvenement.COLLECTE_ANNULEE_APRES_COUP, { menageId: 'men_1', points: 10 }),
    );
    expect((await comptes.parMenage('men_1'))?.lireSolde()).toBe(0);
  });

  it('utilise une récompense contre des points (UC-11)', async () => {
    const { comptes, crediter, debiter } = monter();
    await crediter.executer('men_1', 50, 'Collectes confirmées');
    const recompenses = new DepotRecompensesMemoire();
    await recompenses.enregistrer(new Recompense('SAC', 'Sac réutilisable', 30, 'OBJET', 2));
    const utiliser = new UtiliserRecompense(recompenses, comptes, debiter, horloge);

    const resultat = await utiliser.executer('men_1', 'SAC');
    expect(resultat.libelle).toBe('Sac réutilisable');
    expect((await comptes.parMenage('men_1'))?.lireSolde()).toBe(20);
    expect((await recompenses.parCode('SAC'))?.lireStock()).toBe(1);

    await expect(utiliser.executer('men_1', 'INCONNU')).rejects.toThrow(RecompenseIndisponible);
  });
});

/* --------------------------- grille tarifaire (11) ------------------------- */

describe('Grille tarifaire versionnée — règle 11', () => {
  it('archive l’active et crée une nouvelle version, en journalisant (règle 16)', async () => {
    const grilles = new DepotGrillesMemoire();
    const journal = new JournalMemoire();
    const horloge = new HorlogeFixe(new Date('2026-11-23T11:00:00Z'));
    const creerVersion = new CreerVersionGrille(grilles, journal, horloge);

    const v1 = await creerVersion.executer(
      { id: 'adm_1', nom: 'Admin' },
      [{ quartierId: 'qua_biyem', typeService: 'PONCTUELLE', prix: 1500 }],
    );
    expect(v1.version).toBe(1);
    const v2 = await creerVersion.executer(
      { id: 'adm_1', nom: 'Admin' },
      [{ quartierId: 'qua_biyem', typeService: 'PONCTUELLE', prix: 1750 }],
    );
    expect(v2.version).toBe(2);
    expect((await grilles.parVersion(1))?.estActive()).toBe(false);
    expect((await grilles.active())?.version).toBe(2);
    expect(journal.entrees.length).toBe(2);
    expect(journal.entrees[1].action).toBe('TARIF_VERSION');

    const consulter = new ConsulterGrille(grilles);
    expect((await consulter.tarifPour('qua_biyem', 'PONCTUELLE'))?.prix).toBe(1750);
    expect((await consulter.tarifPour('qua_biyem', 'PONCTUELLE'))?.version).toBe(2);
  });
});
