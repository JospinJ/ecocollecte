import { ErreurMetier } from '@ecocollecte/noyau';
import { RecevoirLotSynchronisation } from './application/recevoir-lot';
import type {
  DepotArbitrages,
  MemoireOperations,
  OperationTerrain,
  ResultatOperation,
} from './application/recevoir-lot';

/* ------------------------------- doublures ------------------------------- */

class MemoireEnMemoire implements MemoireOperations {
  connues = new Map<string, ResultatOperation>();
  async dejaTraitee(cle: string) {
    return this.connues.has(cle);
  }
  async seSouvenir(cle: string, resultat: ResultatOperation) {
    this.connues.set(cle, resultat);
  }
}

class ArbitragesMemoire implements DepotArbitrages {
  ouverts: Array<{ cle: string; demandeId: string; motif: string }> = [];
  async ouvrir(arbitrage: { cle: string; demandeId: string; motif: string }) {
    this.ouverts.push(arbitrage);
  }
  async lister() {
    return [];
  }
}

function montee() {
  const appels: string[] = [];
  const executants = {
    async basculerDisponibilite(_id: string, disponible: boolean) {
      appels.push(`disponibilite:${disponible}`);
      return { id: 'n/a' };
    },
    async enregistrerCollecte(_id: string, donnees: { horodatageSaisie: Date; quantiteReelle: number }) {
      appels.push(`collecte:${donnees.horodatageSaisie.toISOString()}:${donnees.quantiteReelle}`);
      return { id: 'col_genere' };
    },
    async signalerDifficulte(_id: string, donnees: { motif?: string }) {
      appels.push(`difficulte:${donnees.motif}`);
      return { id: 'dif_genere' };
    },
  };
  const memoire = new MemoireEnMemoire();
  const arbitrages = new ArbitragesMemoire();
  const recevoir = new RecevoirLotSynchronisation(memoire, arbitrages, executants);
  return { appels, memoire, arbitrages, recevoir };
}

const position = { latitude: 3.848, longitude: 11.502, precision: 10 };

/* --------------------------------- tests --------------------------------- */

describe('Transversale Synchronisation — règles 12 et 13', () => {
  it('traite le lot dans l’ordre chronologique de SAISIE, pas d’arrivée réseau (règle 13)', async () => {
    const m = montee();
    const operations: OperationTerrain[] = [
      {
        cle: 'cle-0003',
        type: 'COLLECTE',
        demandeId: 'dem_2',
        quantiteReelle: 2,
        horodatageSaisie: '2026-11-23T09:30:00Z',
        position,
      },
      {
        cle: 'cle-0001',
        type: 'COLLECTE',
        demandeId: 'dem_1',
        quantiteReelle: 4,
        horodatageSaisie: '2026-11-23T07:00:00Z',
        position,
      },
      {
        cle: 'cle-0002',
        type: 'DISPONIBILITE',
        disponible: false,
        horodatageSaisie: '2026-11-23T08:00:00Z',
      },
    ];
    const resultats = await m.recevoir.executer('col_1', operations);
    expect(resultats.map((r) => r.cle)).toEqual(['cle-0001', 'cle-0002', 'cle-0003']);
    expect(m.appels[0]).toContain('07:00:00');
    expect(m.appels[1]).toBe('disponibilite:false');
    expect(m.appels[2]).toContain('09:30:00');
    expect(resultats.every((r) => r.statut === 'ACCEPTÉ')).toBe(true);
    expect(resultats.find((r) => r.cle === 'cle-0001')?.id).toBe('col_genere');
  });

  it('rejoue sans doublon : un rejeu renvoie DEJA_TRAITE et n’exécute rien (règle 12)', async () => {
    const m = montee();
    const operation: OperationTerrain = {
      cle: 'cle-stable',
      type: 'COLLECTE',
      demandeId: 'dem_1',
      quantiteReelle: 3,
      horodatageSaisie: '2026-11-23T07:00:00Z',
      position,
    };
    await m.recevoir.executer('col_1', [operation]);
    const appelsApresPremier = m.appels.length;

    const rejoue = await m.recevoir.executer('col_1', [operation]);
    expect(rejoue[0].statut).toBe('DEJA_TRAITE');
    expect(m.appels.length).toBe(appelsApresPremier); // rien n'a été réexécuté
  });

  it('transmet les conflits à l’opérateur pour arbitrage, jamais en silence (UC-14)', async () => {
    const m = montee();
    const executantsConflit = {
      async basculerDisponibilite() {
        return { id: 'n/a' };
      },
      async enregistrerCollecte() {
        throw new ErreurMetier(
          'CONFLIT_DEMANDE_ANNULEE',
          'La demande a été annulée : cette collecte est transmise à l’opérateur pour arbitrage.',
        );
      },
      async signalerDifficulte() {
        return { id: 'dif' };
      },
    };
    const recevoir = new RecevoirLotSynchronisation(m.memoire, m.arbitrages, executantsConflit);
    const resultat = await recevoir.executer('col_1', [
      {
        cle: 'cle-conflit',
        type: 'COLLECTE',
        demandeId: 'dem_annulee',
        quantiteReelle: 2,
        horodatageSaisie: '2026-11-23T07:00:00Z',
        position,
      },
    ]);
    expect(resultat[0].statut).toBe('EN_ARBITRAGE');
    expect(resultat[0].message).toContain('arbitrage');
    expect(m.arbitrages.ouverts.length).toBe(1);
    expect(m.arbitrages.ouverts[0].demandeId).toBe('dem_annulee');
  });

  it('isole chaque opération : un rejet n’arrête pas le lot', async () => {
    const m = montee();
    let echec = true;
    const executants = {
      async basculerDisponibilite() {
        return { id: 'n/a' };
      },
      async enregistrerCollecte() {
        if (echec) {
          echec = false;
          throw new ErreurMetier('MISSION_NON_DISPONIBLE', 'Mission introuvable.');
        }
        return { id: 'col_2' };
      },
      async signalerDifficulte() {
        return { id: 'dif_2' };
      },
    };
    const recevoir = new RecevoirLotSynchronisation(m.memoire, m.arbitrages, executants);
    const resultats = await recevoir.executer('col_1', [
      {
        cle: 'cle-a',
        type: 'COLLECTE',
        demandeId: 'dem_1',
        quantiteReelle: 1,
        horodatageSaisie: '2026-11-23T07:00:00Z',
        position,
      },
      {
        cle: 'cle-b',
        type: 'COLLECTE',
        demandeId: 'dem_2',
        quantiteReelle: 1,
        horodatageSaisie: '2026-11-23T08:00:00Z',
        position,
      },
    ]);
    expect(resultats[0].statut).toBe('REJETE');
    expect(resultats[1].statut).toBe('ACCEPTÉ');
  });

  it('traite difficultés et disponibilités du même lot', async () => {
    const m = montee();
    const resultats = await m.recevoir.executer('col_1', [
      {
        cle: 'cle-dif',
        type: 'DIFFICULTE',
        demandeId: 'dem_9',
        motif: 'USAGER_ABSENT',
        horodatageSaisie: '2026-11-23T07:30:00Z',
      },
      {
        cle: 'cle-dis',
        type: 'DISPONIBILITE',
        disponible: true,
        horodatageSaisie: '2026-11-23T07:00:00Z',
      },
    ]);
    expect(resultats.find((r) => r.cle === 'cle-dif')?.id).toBe('dif_genere');
    expect(m.appels).toContain('disponibilite:true');
  });
});
