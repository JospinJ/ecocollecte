import { HorlogeFixe } from '@ecocollecte/noyau';
import type { EntreeJournal, JournalAudit } from '../../transverses/audit/domaine/ports';
import type { ConfigurationSimulation } from '../paiement/domaine/ports';
import type { ServiceOtp } from '../identite/domaine/ports';
import { Quartier } from './domaine/entites';
import type { GestionComptes } from './domaine/ports';
import {
  ConsulterEtatIntegrations,
  GererComptes,
  GererQuartiers,
  PiloterSimulation,
} from './application/cas-utilisation';

/* ------------------------------- doublures ------------------------------- */

class JournalMemoire implements JournalAudit {
  entrees: EntreeJournal[] = [];
  async journaliser(entree: EntreeJournal) {
    this.entrees.push(entree);
  }
  async consulter(filtre?: { action?: string }) {
    return filtre?.action ? this.entrees.filter((e) => e.action === filtre.action) : this.entrees;
  }
}

class ComptesMemoire implements GestionComptes {
  comptes = new Map<string, { statut: string; role: string }>();
  async creer(donnees: { role: string; statut?: string }) {
    const id = `cpt_${this.comptes.size + 1}`;
    this.comptes.set(id, { statut: 'ACTIF', role: donnees.role });
    return id;
  }
  async changerStatut(id: string, statut: 'ACTIF' | 'SUSPENDU') {
    const compte = this.comptes.get(id);
    if (!compte) {
      return false;
    }
    compte.statut = statut;
    return true;
  }
  async lister() {
    return [...this.comptes.entries()].map(([id, c]) => ({
      id,
      nom: '',
      telephone: '',
      role: c.role,
      statut: c.statut,
    }));
  }
}

class ConfigurationSimulationMemoire implements ConfigurationSimulation {
  scenario: 'SUCCES' | 'SOLDE_INSUFFISANT' | 'DELAI_ATTENTE' | 'DOUBLE_DEBIT' | null = null;
  taux = 0;
  async imposerScenario(scenario: ConfigurationSimulationMemoire['scenario'], tauxEchec?: number) {
    this.scenario = scenario;
    if (tauxEchec !== undefined) {
      this.taux = tauxEchec;
    }
  }
  async consommerScenarioImpose() {
    const scenario = this.scenario;
    this.scenario = null;
    return scenario;
  }
  async lireScenarioImpose() {
    return this.scenario;
  }
  async lireTauxEchec() {
    return this.taux;
  }
}

class OtpMemoire implements ServiceOtp {
  async genererEtEnvoyer() {
    return;
  }
  async verifier() {
    return true;
  }
  codeEnClairSiDemo() {
    return null;
  }
  listerRecents() {
    return [{ telephone: '+237690123456', code: '123456', emisLe: new Date(), consomme: false }];
  }
}

const polygone = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [11.49, 3.84],
      [11.5, 3.84],
      [11.5, 3.85],
      [11.49, 3.85],
      [11.49, 3.84],
    ],
  ],
};

/* --------------------------------- tests --------------------------------- */

describe('UC-21 — comptes et habilitations (journalisés, règle 16)', () => {
  const horloge = new HorlogeFixe(new Date('2026-11-23T09:00:00Z'));
  const journal = new JournalMemoire();
  const comptes = new ComptesMemoire();
  const gerer = new GererComptes(comptes, journal, { hacher: async (m) => `h(${m})` }, horloge);

  it('crée un compte opérateur et journalise l’action sensible', async () => {
    const { id } = await gerer.creer({ id: 'adm_1', nom: 'Admin' }, {
      nom: 'GreenYaounde',
      telephone: '670000001',
      role: 'OPERATEUR',
      motDePasse: 'secret123',
    });
    expect(comptes.comptes.has(id)).toBe(true);
    expect(journal.entrees.at(-1)?.action).toBe('COMPTE_CREATION');
  });

  it('habilite (suspend/réactive) et journalise avant/après', async () => {
    const resultat = await gerer.habiliter({ id: 'adm_1', nom: 'Admin' }, 'cpt_1', 'SUSPENDU');
    expect(resultat.statut).toBe('SUSPENDU');
    expect(journal.entrees.at(-1)?.action).toBe('COMPTE_HABILITATION');
    expect(journal.entrees.at(-1)?.valeurApres).toBe('SUSPENDU');
  });
});

describe('UC-22 — quartiers', () => {
  const horloge = new HorlogeFixe(new Date('2026-11-23T09:00:00Z'));
  const journal = new JournalMemoire();
  const quartiersDepot = {
    quartiers: new Map<string, Quartier>(),
    async enregistrer(quartier: Quartier) {
      this.quartiers.set(quartier.id, quartier);
    },
    async parId(id: string) {
      return this.quartiers.get(id) ?? null;
    },
    async lister() {
      return [...this.quartiers.values()];
    },
    async zonesDemandees() {
      return [];
    },
  };
  const gerer = new GererQuartiers(quartiersDepot, journal, horloge);

  it('crée un quartier fermé, l’ouvre de bout en bout, journalise avant/après', async () => {
    const quartier = await gerer.creer({ id: 'adm_1', nom: 'Admin' }, { nom: 'Melen', limites: polygone });
    expect(quartier.estOuvertAuService()).toBe(false);

    const ouvert = await gerer.ouvrir({ id: 'adm_1', nom: 'Admin' }, quartier.id, true);
    expect(ouvert.estOuvertAuService()).toBe(true);
    expect(journal.entrees.at(-1)?.action).toBe('QUARTIER_OUVERTURE');
    expect(journal.entrees.at(-1)?.valeurAvant).toBe('false');
    expect(journal.entrees.at(-1)?.valeurApres).toBe('true');

    const ferme = await gerer.ouvrir({ id: 'adm_1', nom: 'Admin' }, quartier.id, false);
    expect(ferme.estOuvertAuService()).toBe(false);
  });
});

describe('UC-23 — intégrations et panneau de simulation', () => {
  it('expose l’état sans consommer le scénario imposé, et le pilote', async () => {
    const configuration = new ConfigurationSimulationMemoire();
    const otp = new OtpMemoire();
    const notifications = {
      async listerRecentes() {
        return [];
      },
    };
    const consulter = new ConsulterEtatIntegrations(configuration, otp, notifications, 'simulee');
    await configuration.imposerScenario('DOUBLE_DEBIT');

    const etat = await consulter.executer();
    expect(etat.passerellePaiementActive).toBe('simulee');
    expect(etat.scenarioImpose).toBe('DOUBLE_DEBIT'); // lu, pas consommé
    expect(await configuration.lireScenarioImpose()).toBe('DOUBLE_DEBIT');
    expect(etat.codesOtpRecents.length).toBe(1);

    const piloter = new PiloterSimulation(configuration);
    await piloter.executer('SOLDE_INSUFFISANT', 0.2);
    expect(await configuration.lireScenarioImpose()).toBe('SOLDE_INSUFFISANT');
    expect(await configuration.lireTauxEchec()).toBe(0.2);
  });
});
