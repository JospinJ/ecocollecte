import {
  BusEvenementsEnMemoire,
  ErreurMetier,
  HorlogeFixe,
  Position,
  TypesEvenement,
  evenement,
} from '@ecocollecte/noyau';
import { Collecte } from './domaine/entites';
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
  VueDemandeTerrain,
} from './domaine/ports';
import {
  AccepterMission,
  BasculerDisponibilite,
  ConsulterMissions,
  EnregistrerCollecte,
  EvaluerCollecte,
  SignalerDifficulte,
} from './application/cas-utilisation';

/* ------------------------------- doublures ------------------------------- */

class DemandesMemoire implements ManipulationDemandes {
  demandes = new Map<string, VueDemandeTerrain>();
  async trouver(id: string) {
    return this.demandes.get(id) ?? null;
  }
  async affecter(id: string, collecteurId: string) {
    const demande = this.demandes.get(id);
    if (!demande || demande.statut !== 'EN_ATTENTE') {
      return false;
    }
    this.demandes.set(id, { ...demande, statut: 'AFFECTEE', collecteurId });
    return true;
  }
  async demarrer(id: string) {
    const demande = this.demandes.get(id);
    if (demande) {
      this.demandes.set(id, { ...demande, statut: 'EN_COURS' });
    }
    return true;
  }
  async realiser(id: string, _horodatage: Date) {
    const demande = this.demandes.get(id);
    if (demande) {
      this.demandes.set(id, { ...demande, statut: 'REALISEE' });
    }
    return true;
  }
  async marquerNonHonoree(id: string) {
    const demande = this.demandes.get(id);
    if (demande) {
      this.demandes.set(id, { ...demande, statut: 'NON_HONOREE' });
    }
    return true;
  }
}

class CollectesMemoire implements EcritureCollectes, LectureCollectes {
  collectes: Collecte[] = [];
  async enregistrer(collecte: Collecte) {
    this.collectes = [...this.collectes.filter((c) => c.id !== collecte.id), collecte];
  }
  async parDemande(demandeId: string) {
    return this.collectes.find((c) => c.demandeId === demandeId) ?? null;
  }
  async parCollecteur(collecteurId: string) {
    return this.collectes.filter((c) => c.collecteurId === collecteurId);
  }
}

class DifficultesMemoire implements DepotDifficultes, CompteurDifficultes {
  compte = 0;
  async enregistrer() {
    this.compte += 1;
  }
  async parDemande() {
    return null;
  }
  async compterParDomicile() {
    return this.compte;
  }
}

class EvaluationsMemoire implements DepotEvaluations {
  evaluations: Array<{ id: string; note: number }> = [];
  async enregistrer(evaluation: { id: string; lireNote(): number }) {
    this.evaluations.push({ id: evaluation.id, note: evaluation.lireNote() });
  }
  async parCollecte() {
    return null;
  }
}

const domicilePosition = Position.creer(3.848, 11.502, 8);
const positionProche = Position.creer(3.8482, 11.5022, 8); // ~35 m
const positionLoin = Position.creer(3.852, 11.507, 8); // ~700 m

function demandeDiffusee(): VueDemandeTerrain {
  return {
    id: 'dem_1',
    menageId: 'men_1',
    statut: 'EN_ATTENTE',
    diffusee: true,
    quartierId: 'qua_biyem',
    domicileId: 'dom_1',
    creneau: { debut: '2026-11-23T14:00:00Z', fin: '2026-11-23T16:00:00Z' },
    quantiteEstimee: 2,
    collecteurId: null,
  };
}

function monter() {
  const horloge = new HorlogeFixe(new Date('2026-11-23T09:00:00Z'));
  const bus = new BusEvenementsEnMemoire();
  const demandes = new DemandesMemoire();
  const collectes = new CollectesMemoire();
  const domiciles: LectureDomicilesCollecte = {
    async positionDuDomicile() {
      return { latitude: domicilePosition.latitude, longitude: domicilePosition.longitude };
    },
  };
  const enregistrer = new EnregistrerCollecte(demandes, domiciles, collectes, bus, horloge);
  return { horloge, bus, demandes, collectes, enregistrer, difficultes: new DifficultesMemoire() };
}

/* --------------------------------- tests --------------------------------- */

describe('UC-14 — enregistrement d’une collecte', () => {
  it('conserve l’horodatage de la saisie terrain (règle 13) et produit un code', async () => {
    const m = monter();
    m.demandes.demandes.set('dem_1', demandeDiffusee());
    const saisie = new Date('2026-11-23T07:00:00Z'); // saisi à 7 h, transmis à midi
    const collecte = await m.enregistrer.executer('col_1', {
      demandeId: 'dem_1',
      quantiteReelle: 3,
      horodatageSaisie: saisie,
      position: { latitude: positionProche.latitude, longitude: positionProche.longitude, precision: 8 },
    });
    expect(collecte.horodatage.getTime()).toBe(saisie.getTime());
    expect(collecte.codeConfirmation).toMatch(/^\d{6}$/);
    expect(collecte.estAVerifier()).toBe(false);
    expect((await m.demandes.demandes.get('dem_1'))?.statut).toBe('REALISEE');
  });

  it('marque « à vérifier » et remonte à l’opérateur sans bloquer (règle 6)', async () => {
    const m = monter();
    m.demandes.demandes.set('dem_1', demandeDiffusee());
    const aVerifier: number[] = [];
    m.bus.abonner(TypesEvenement.COLLECTE_A_VERIFIER, (e) => {
      aVerifier.push(Number(e.donnees.ecartMetres));
    });
    const collecte = await m.enregistrer.executer('col_1', {
      demandeId: 'dem_1',
      quantiteReelle: 3,
      horodatageSaisie: new Date('2026-11-23T07:00:00Z'),
      position: { latitude: positionLoin.latitude, longitude: positionLoin.longitude, precision: 8 },
    });
    expect(collecte.estAVerifier()).toBe(true);
    expect(collecte.lireEcartMetres()).toBeGreaterThan(100);
    expect(aVerifier.length).toBe(1);
    expect((await m.collectes.parDemande('dem_1'))?.estAVerifier()).toBe(true);
  });

  it('refuse une collecte sur demande annulée : arbitrage, jamais de silence (UC-14)', async () => {
    const m = monter();
    const annulee = { ...demandeDiffusee(), statut: 'ANNULEE' as const };
    m.demandes.demandes.set('dem_1', annulee);
    await expect(
      m.enregistrer.executer('col_1', {
        demandeId: 'dem_1',
        quantiteReelle: 2,
        horodatageSaisie: new Date(),
        position: { latitude: 3.848, longitude: 11.502, precision: 8 },
      }),
    ).rejects.toThrow(ErreurMetier);
  });
});

describe('UC-13 — acceptation de mission', () => {
  it('affecte une mission EN_ATTENTE diffusée, refuse une mission déjà affectée', async () => {
    const m = monter();
    m.demandes.demandes.set('dem_1', demandeDiffusee());
    const bus = new BusEvenementsEnMemoire();
    const accepter = new AccepterMission(m.demandes, bus);
    const resultat = await accepter.executer('col_1', 'dem_1');
    expect(resultat.statut).toBe('AFFECTEE');

    const autre = new AccepterMission(m.demandes, bus);
    await expect(autre.executer('col_2', 'dem_1')).rejects.toThrow(ErreurMetier);
  });

  it('bascule la disponibilité du collecteur (UC-12) et trie les missions par créneau', async () => {
    const changements: Array<{ id: string; disponible: boolean }> = [];
    const gestion: GestionDisponibilite = {
      async basculer(id, disponible) {
        changements.push({ id, disponible });
      },
      async quartierDuCollecteur() {
        return 'qua_biyem';
      },
    };
    const basculer = new BasculerDisponibilite(gestion);
    await basculer.executer('col_1', true);
    expect(changements).toEqual([{ id: 'col_1', disponible: true }]);

    const missions: LectureMissions = {
      async missionsDuCollecteur() {
        return [
          {
            demandeId: 'dem_2',
            menageNom: 'A',
            menageTelephone: '+237690000002',
            domicile: { position: { latitude: 3.85, longitude: 11.51 }, repereAcces: 'x', quartierNom: 'Biyem-Assi' },
            creneau: { debut: '2026-11-23T15:00:00Z', fin: '2026-11-23T17:00:00Z' },
            quantiteEstimee: 1,
            statut: 'EN_ATTENTE',
            distanceMetres: 500,
          },
          {
            demandeId: 'dem_1',
            menageNom: 'B',
            menageTelephone: '+237690000001',
            domicile: { position: { latitude: 3.84, longitude: 11.5 }, repereAcces: 'y', quartierNom: 'Biyem-Assi' },
            creneau: { debut: '2026-11-23T14:00:00Z', fin: '2026-11-23T16:00:00Z' },
            quantiteEstimee: 2,
            statut: 'EN_ATTENTE',
            distanceMetres: 900,
          },
        ];
      },
    };
    const consulter = new ConsulterMissions(missions);
    const triees = await consulter.executer('col_1');
    expect(triees[0].demandeId).toBe('dem_1'); // créneau le plus tôt d'abord
  });
});

describe('UC-15 — signalement de difficulté', () => {
  it('crée la difficulté et déclenche la proposition de point de remise au seuil (règle 15)', async () => {
    const m = monter();
    m.demandes.demandes.set('dem_1', demandeDiffusee());
    const repetees: number[] = [];
    m.bus.abonner(TypesEvenement.DIFFICULTE_REPETEE, (e) => {
      repetees.push(Number(e.donnees.repetitions));
    });
    const signaler = new SignalerDifficulte(m.demandes, m.difficultes, m.difficultes, m.bus, m.horloge, 3);

    for (let i = 0; i < 3; i++) {
      await signaler.executer('col_1', {
        demandeId: 'dem_1',
        motif: 'DOMICILE_INACCESSIBLE',
        horodatageSaisie: new Date(),
      });
    }
    expect(m.difficultes.compte).toBe(3);
    expect(repetees).toEqual([3]);
    expect((await m.demandes.demandes.get('dem_1'))?.statut).toBe('NON_HONOREE');
  });
});

describe('UC-08 — évaluation après confirmation', () => {
  it('accepte une note de 1 à 5 sur une collecte récente, refuse au-delà de 48 h (règle 7)', async () => {
    const m = monter();
    m.demandes.demandes.set('dem_1', demandeDiffusee());
    const collecte = await m.enregistrer.executer('col_1', {
      demandeId: 'dem_1',
      quantiteReelle: 2,
      horodatageSaisie: new Date('2026-11-23T07:00:00Z'),
      position: { latitude: positionProche.latitude, longitude: positionProche.longitude, precision: 8 },
    });
    collecte.confirmer(new Date('2026-11-23T08:00:00Z'));
    await m.collectes.enregistrer(collecte);

    const evaluations = new EvaluationsMemoire();
    const evaluerRecement = new EvaluerCollecte(m.collectes, evaluations, m.horloge, 48);
    const evaluation = await evaluerRecement.executer('men_1', { demandeId: 'dem_1', note: 5 });
    expect(evaluation.lireNote()).toBe(5);

    const horlogeTroisJours = new HorlogeFixe(new Date('2026-11-26T08:00:00Z'));
    const evaluerTard = new EvaluerCollecte(m.collectes, evaluations, horlogeTroisJours, 48);
    await expect(
      evaluerTard.executer('men_1', { demandeId: 'dem_1', note: 4 }),
    ).rejects.toThrow(ErreurMetier);
  });
});
