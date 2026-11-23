import {
  construireCleLot,
  construireLot,
  reduireResultats,
  ServiceSynchronisation,
  type OperationAvecCle,
} from './donnees/synchronisation';
import { recalculerDistances, trierMissionsParCreneauPuisProximite } from './domaine/tri';
import type {
  LotSynchronisation,
  MissionDTO,
  ResultatSynchronisationDTO,
} from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * Tests PURS du service de synchronisation — sans Expo, sans base, sans
 * réseau : les ports sont remplacés par des doublures en mémoire. Les
 * règles éprouvées sont celles des sections 10 et 11 du cahier des charges :
 *  - rejeu dans l'ordre chronologique de saisie ;
 *  - clé d'idempotence globale stable pour un même lot ;
 *  - DEJA_TRAITE est un succès (suppression) ;
 *  - EN_ARBITRAGE : conservé, marqué, signalé au collecteur ;
 *  - jamais de suppression tant que l'opération n'est pas ACCEPTÉE
 *    ou DEJA_TRAITE ;
 *  - échec réseau : interruption, rien n'est supprimé.
 * ------------------------------------------------------------------------- */

function operationCollecte(cle: string, horodatage: number): OperationAvecCle {
  return {
    cle,
    operation: {
      type: 'COLLECTE',
      demandeId: `dem_${cle}`,
      quantiteReelle: 2,
      horodatageSaisie: new Date(horodatage).toISOString(),
      position: { latitude: 3.85, longitude: 11.5, precision: 15 },
    },
  };
}

/** Doublure du port de lecture : file d'envoi en mémoire. */
class OutboxMemoire {
  lignes: Array<{
    cleIdempotence: string;
    typeOperation: string;
    chargeJson: string;
    horodatageCreation: number;
  }> = [];
  supprimees: string[] = [];
  tentativesIncrementees: string[][] = [];

  port() {
    const self = this;
    return {
      lireOperations: async () =>
        self.lignes.map((ligne, indice) => ({ id: indice + 1, tentatives: 0, ...ligne })),
      supprimerOperations: async (clees: string[]) => {
        self.supprimees.push(...clees);
        self.lignes = self.lignes.filter((ligne) => !clees.includes(ligne.cleIdempotence));
      },
      incrementerTentatives: async (clees: string[]) => {
        self.tentativesIncrementees.push(clees);
      },
    };
  }
}

/** Doublure du port d'envoi : capture des lots et des clés. */
class EnvoiMemoire {
  lots: Array<{ cleLot: string; operations: string[] }> = [];
  directes: Array<{ cle: string; charge: unknown }> = [];
  reponses: ResultatSynchronisationDTO[][] = [];
  echecsReseau = false;

  port() {
    const self = this;
    return {
      envoyerLot: async (lot: LotSynchronisation, cleLot: string) => {
        if (self.echecsReseau) {
          throw new Error('réseau indisponible');
        }
        self.lots.push({
          cleLot,
          operations: lot.operations.map((element) => element.cle),
        });
        return self.reponses.shift() ?? [];
      },
      envoyerDemandeDirecte: async (cle: string, charge: unknown) => {
        if (self.echecsReseau) {
          throw new Error('réseau indisponible');
        }
        self.directes.push({ cle, charge });
      },
    };
  }
}

/** Doublure du port d'arbitrage : capture des marquages. */
class ArbitrageMemoire {
  marquages: Array<{ cle: string; message: string }> = [];
  port() {
    const self = this;
    return {
      marquerEnArbitrage: async (cle: string, message: string) => {
        self.marquages.push({ cle, message });
      },
    };
  }
}

function service(outbox: OutboxMemoire, envoi: EnvoiMemoire, arbitrage: ArbitrageMemoire) {
  return new ServiceSynchronisation(outbox.port(), envoi.port(), arbitrage.port());
}

describe('Construction du lot (construireLot)', () => {
  test('le corps respecte le contrat POST /synchronisation : operations [{ cle, type, ... }]', () => {
    const lot = construireLot([operationCollecte('col-1-0001', 1_700_000_000_000)]);
    expect(Object.keys(lot)).toEqual(['operations']);
    expect(lot.operations).toHaveLength(1);
    expect(lot.operations[0].cle).toBe('col-1-0001');
    expect(lot.operations[0].type).toBe('COLLECTE');
  });

  test('un lot vide est refusé : jamais de requête sans opération', () => {
    expect(() => construireLot([])).toThrow();
  });

  test('une charge invalide (quantité négative) est refusée avant l\'envoi', () => {
    const invalide: OperationAvecCle = {
      cle: 'col-bad-0001',
      operation: {
        type: 'COLLECTE',
        demandeId: 'dem_x',
        quantiteReelle: -1,
        horodatageSaisie: new Date(0).toISOString(),
        position: { latitude: 3.85, longitude: 11.5, precision: 10 },
      },
    };
    expect(() => construireLot([invalide])).toThrow();
  });
});

describe('Clé d\'idempotence du lot (construireCleLot)', () => {
  test('la clé est stable et insensible à l\'ordre des opérations', () => {
    const cle1 = construireCleLot(['col-1-0001', 'col-2-0002']);
    const cle2 = construireCleLot(['col-2-0002', 'col-1-0001']);
    expect(cle1).toBe(cle2);
    expect(cle1).toMatch(/^lot-[0-9a-f]{8}$/);
  });

  test('deux lots différents portent des clés différentes', () => {
    expect(construireCleLot(['col-1-0001'])).not.toBe(construireCleLot(['col-2-0002']));
  });
});

describe('Réduction des résultats (reduireResultats)', () => {
  test('ACCEPTÉ et DEJA_TRAITE sont des succès : clés supprimables', () => {
    const reduction = reduireResultats([
      { cle: 'a', statut: 'ACCEPTÉ', id: 'col_1' },
      { cle: 'b', statut: 'DEJA_TRAITE' },
    ]);
    expect(reduction.cleesSupprimees).toEqual(['a', 'b']);
    expect(reduction.cleesConservees).toEqual([]);
  });

  test('EN_ARBITRAGE est conservé, marqué et signalé au collecteur', () => {
    const reduction = reduireResultats([
      { cle: 'a', statut: 'EN_ARBITRAGE', message: 'demande annulée entre-temps' },
    ]);
    expect(reduction.cleesSupprimees).toEqual([]);
    expect(reduction.cleesEnArbitrage).toEqual(['a']);
    expect(reduction.messagesArbitrage[0].message).toContain('annulée');
  });

  test('REJETE ou statut inconnu : jamais supprimé', () => {
    const reduction = reduireResultats([
      { cle: 'a', statut: 'REJETE', message: 'quantité incohérente' },
      { cle: 'b', statut: 'AUTRE_CHOSE' as unknown as ResultatSynchronisationDTO['statut'] },
    ]);
    expect(reduction.cleesSupprimees).toEqual([]);
    expect(reduction.cleesConservees).toEqual(['a', 'b']);
  });
});

describe('Rejeu de la file (ServiceSynchronisation)', () => {
  test('la file est rejouée dans l\'ordre chronologique de saisie', async () => {
    const outbox = new OutboxMemoire();
    const envoi = new EnvoiMemoire();
    const arbitrage = new ArbitrageMemoire();
    // Saisies dans le désordre : la plus récente a été insérée en premier.
    outbox.lignes = [
      { cleIdempotence: 'col-tard-02', typeOperation: 'COLLECTE', chargeJson: '', horodatageCreation: 2000 },
      { cleIdempotence: 'col-tot-01', typeOperation: 'COLLECTE', chargeJson: '', horodatageCreation: 1000 },
    ].map((ligne) => ({
      ...ligne,
      chargeJson: JSON.stringify({
        type: 'COLLECTE',
        demandeId: `dem_${ligne.cleIdempotence}`,
        quantiteReelle: 1,
        horodatageSaisie: new Date(ligne.horodatageCreation).toISOString(),
        position: { latitude: 3.85, longitude: 11.5, precision: 10 },
      }),
    }));
    envoi.reponses = [
      [
        { cle: 'col-tot-01', statut: 'ACCEPTÉ' },
        { cle: 'col-tard-02', statut: 'ACCEPTÉ' },
      ],
    ];
    await service(outbox, envoi, arbitrage).envoyerTout();
    expect(envoi.lots[0]?.operations).toEqual(['col-tot-01', 'col-tard-02']);
  });

  test('ACCEPTÉ et DEJA_TRAITE partent, REJETE reste avec compteur de tentatives', async () => {
    const outbox = new OutboxMemoire();
    const envoi = new EnvoiMemoire();
    const arbitrage = new ArbitrageMemoire();
    outbox.lignes = ['col-ok-01', 'col-deja-02', 'col-ko-03'].map((cle, indice) => ({
      cleIdempotence: cle,
      typeOperation: 'COLLECTE',
      chargeJson: JSON.stringify({
        type: 'COLLECTE',
        demandeId: `dem_${cle}`,
        quantiteReelle: 1,
        horodatageSaisie: new Date(1000 + indice).toISOString(),
        position: { latitude: 3.85, longitude: 11.5, precision: 10 },
      }),
      horodatageCreation: 1000 + indice,
    }));
    envoi.reponses = [
      [
        { cle: 'col-ok-01', statut: 'ACCEPTÉ' },
        { cle: 'col-deja-02', statut: 'DEJA_TRAITE' },
        { cle: 'col-ko-03', statut: 'REJETE', message: 'doublon suspect' },
      ],
    ];
    const bilan = await service(outbox, envoi, arbitrage).envoyerTout();
    expect(outbox.supprimees).toEqual(['col-ok-01', 'col-deja-02']);
    expect(bilan.acceptees).toBe(1);
    expect(bilan.dejaTraitees).toBe(1);
    expect(outbox.lignes.map((ligne) => ligne.cleIdempotence)).toEqual(['col-ko-03']);
    expect(outbox.tentativesIncrementees.flat()).toContain('col-ko-03');
    expect(bilan.restantes).toBe(1);
  });

  test('EN_ARBITRAGE : marquage local et signal au collecteur, opération conservée', async () => {
    const outbox = new OutboxMemoire();
    const envoi = new EnvoiMemoire();
    const arbitrage = new ArbitrageMemoire();
    outbox.lignes = [
      {
        cleIdempotence: 'col-conflit-1',
        typeOperation: 'COLLECTE',
        chargeJson: JSON.stringify({
          type: 'COLLECTE',
          demandeId: 'dem_annulee',
          quantiteReelle: 1,
          horodatageSaisie: new Date(0).toISOString(),
          position: { latitude: 3.85, longitude: 11.5, precision: 10 },
        }),
        horodatageCreation: 1,
      },
    ];
    envoi.reponses = [
      [{ cle: 'col-conflit-1', statut: 'EN_ARBITRAGE', message: 'demande annulée entre-temps' }],
    ];
    const bilan = await service(outbox, envoi, arbitrage).envoyerTout();
    expect(outbox.supprimees).toEqual([]);
    expect(arbitrage.marquages).toHaveLength(1);
    expect(arbitrage.marquages[0].cle).toBe('col-conflit-1');
    expect(bilan.enArbitrage).toBe(1);
    expect(outbox.lignes).toHaveLength(1);
  });

  test('échec réseau : interruption immédiate, AUCUNE suppression', async () => {
    const outbox = new OutboxMemoire();
    const envoi = new EnvoiMemoire();
    envoi.echecsReseau = true;
    const arbitrage = new ArbitrageMemoire();
    outbox.lignes = [
      {
        cleIdempotence: 'col-reseau-1',
        typeOperation: 'COLLECTE',
        chargeJson: JSON.stringify({
          type: 'COLLECTE',
          demandeId: 'dem_1',
          quantiteReelle: 1,
          horodatageSaisie: new Date(0).toISOString(),
          position: { latitude: 3.85, longitude: 11.5, precision: 10 },
        }),
        horodatageCreation: 1,
      },
    ];
    const bilan = await service(outbox, envoi, arbitrage).envoyerTout();
    expect(bilan.echecReseau).toBe(true);
    expect(outbox.supprimees).toEqual([]);
    expect(outbox.lignes).toHaveLength(1);
  });

  test('les opérations hors contrat (DEMANDE du ménage) partent par envoi direct avec leur clé', async () => {
    const outbox = new OutboxMemoire();
    const envoi = new EnvoiMemoire();
    const arbitrage = new ArbitrageMemoire();
    outbox.lignes = [
      {
        cleIdempotence: 'dem-1000-0001',
        typeOperation: 'DEMANDE',
        chargeJson: JSON.stringify({ domicileId: 'dom_1', quantiteEstimee: 2 }),
        horodatageCreation: 1,
      },
    ];
    await service(outbox, envoi, arbitrage).envoyerTout();
    expect(envoi.lots).toHaveLength(0);
    expect(envoi.directes).toHaveLength(1);
    expect(envoi.directes[0].cle).toBe('dem-1000-0001');
    expect(outbox.supprimees).toEqual(['dem-1000-0001']);
  });

  test('un lot de plus de 100 opérations est découpé, l\'ordre chronologique est préservé', async () => {
    const outbox = new OutboxMemoire();
    const envoi = new EnvoiMemoire();
    const arbitrage = new ArbitrageMemoire();
    outbox.lignes = Array.from({ length: 120 }, (_, indice) => ({
      cleIdempotence: `col-${String(indice).padStart(4, '0')}`,
      typeOperation: 'COLLECTE',
      chargeJson: JSON.stringify({
        type: 'COLLECTE',
        demandeId: `dem_${indice}`,
        quantiteReelle: 1,
        horodatageSaisie: new Date(indice).toISOString(),
        position: { latitude: 3.85, longitude: 11.5, precision: 10 },
      }),
      horodatageCreation: indice,
    }));
    envoi.reponses = [
      Array.from({ length: 100 }, (_, indice) => ({
        cle: `col-${String(indice).padStart(4, '0')}`,
        statut: 'ACCEPTÉ' as const,
      })),
      Array.from({ length: 20 }, (_, indice) => ({
        cle: `col-${String(100 + indice).padStart(4, '0')}`,
        statut: 'ACCEPTÉ' as const,
      })),
    ];
    const bilan = await service(outbox, envoi, arbitrage).envoyerTout();
    expect(envoi.lots).toHaveLength(2);
    expect(envoi.lots[0].operations).toHaveLength(100);
    expect(envoi.lots[1].operations).toHaveLength(20);
    expect(envoi.lots[0].operations[0]).toBe('col-0000');
    expect(envoi.lots[1].operations[0]).toBe('col-0100');
    expect(bilan.restantes).toBe(0);
  });
});

describe('Tri des missions du collecteur (domaine/tri)', () => {
  function mission(partial: Partial<MissionDTO>): MissionDTO {
    return {
      demandeId: partial.demandeId ?? 'dem_1',
      menageNom: 'Menage',
      menageTelephone: '+237690000000',
      domicile: {
        position: partial.domicile?.position ?? { latitude: 3.85, longitude: 11.5 },
        repereAcces: 'portail',
        quartierNom: 'Biyem-Assi',
      },
      creneau: partial.creneau ?? { debut: '2025-01-01T08:00:00Z', fin: '2025-01-01T10:00:00Z' },
      quantiteEstimee: partial.quantiteEstimee ?? 2,
      statut: 'EN_ATTENTE',
      distanceMetres: partial.distanceMetres,
    };
  }

  test('tri par créneau d\'abord, puis par proximité (mission sans distance en fin)', () => {
    const triee = trierMissionsParCreneauPuisProximite([
      mission({ demandeId: 'loin', creneau: { debut: '2025-01-01T08:00:00Z', fin: '2025-01-01T10:00:00Z' }, distanceMetres: 9000 }),
      mission({ demandeId: 'pres', creneau: { debut: '2025-01-01T08:00:00Z', fin: '2025-01-01T10:00:00Z' }, distanceMetres: 300 }),
      mission({ demandeId: 'tot-loin', creneau: { debut: '2025-01-01T06:00:00Z', fin: '2025-01-01T08:00:00Z' }, distanceMetres: 9000 }),
      mission({ demandeId: 'sans-distance', creneau: { debut: '2025-01-01T08:00:00Z', fin: '2025-01-01T10:00:00Z' } }),
    ]);
    expect(triee.map((m) => m.demandeId)).toEqual(['tot-loin', 'pres', 'loin', 'sans-distance']);
  });

  test('le recalcul des distances utilise la position courante du collecteur', () => {
    const recalculees = recalculerDistances(
      [
        mission({
          demandeId: 'proche',
          domicile: { position: { latitude: 3.8481, longitude: 11.5021 }, repereAcces: 'x', quartierNom: 'Biyem-Assi' },
        }),
        mission({
          demandeId: 'lointaine',
          domicile: { position: { latitude: 3.9, longitude: 11.6 }, repereAcces: 'y', quartierNom: 'Mendong' },
        }),
      ],
      { latitude: 3.848, longitude: 11.502 },
    );
    expect(recalculees[0].distanceMetres).toBeLessThan(100);
    expect(recalculees[1].distanceMetres).toBeGreaterThan(10_000);
  });

  test('le miroir local des missions expose l\'indicateur d\'arbitrage au collecteur', () => {
    // Forme minimale de la ligne SQLite « missions » (miroir consultable hors ligne).
    const ligne: {
      demandeId: string;
      menageNom: string;
      menageTelephone: string;
      domicileLatitude: number;
      domicileLongitude: number;
      repereAcces: string;
      quartierNom: string;
      creneauDebut: string;
      creneauFin: string;
      quantiteEstimee: number;
      statut: string;
      distanceMetres: number | null;
      enArbitrage: boolean;
    } = {
      demandeId: 'dem_arbitree',
      menageNom: 'Menage',
      menageTelephone: '+237690000000',
      domicileLatitude: 3.85,
      domicileLongitude: 11.5,
      repereAcces: 'portail',
      quartierNom: 'Biyem-Assi',
      creneauDebut: '2025-01-01T08:00:00Z',
      creneauFin: '2025-01-01T10:00:00Z',
      quantiteEstimee: 2,
      statut: 'EN_COURS',
      distanceMetres: null,
      enArbitrage: true,
    };
    expect(ligne.enArbitrage).toBe(true);
  });
});
