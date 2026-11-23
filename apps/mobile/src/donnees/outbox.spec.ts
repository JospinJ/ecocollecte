import {
  construireCleIdempotence,
  decouperEnLots,
  decoderOperation,
  dedupliquerParCle,
  estOperationTerrain,
  incrementerTentatives,
  separerOperations,
  trierChronologiquement,
  type OperationEnAttente,
} from './sqlite/outbox';

/* ---------------------------------------------------------------------------
 * Tests PURS de la file d'envoi (outbox) — aucun Expo, aucune base :
 * la persistance (base.ts) ne fait qu'appliquer ces fonctions.
 * ------------------------------------------------------------------------- */

function operation(partial: Partial<OperationEnAttente>): OperationEnAttente {
  return {
    id: partial.id ?? 1,
    cleIdempotence: partial.cleIdempotence ?? 'col-1000-0001',
    typeOperation: partial.typeOperation ?? 'COLLECTE',
    chargeJson:
      partial.chargeJson ??
      JSON.stringify({
        type: 'COLLECTE',
        demandeId: 'dem_123456',
        quantiteReelle: 3,
        horodatageSaisie: new Date('2025-01-01T08:00:00Z').toISOString(),
        position: { latitude: 3.85, longitude: 11.5, precision: 12 },
      }),
    horodatageCreation: partial.horodatageCreation ?? 1000,
    tentatives: partial.tentatives ?? 0,
  };
}

describe('File d\'envoi (outbox) — logique pure', () => {
  test('le tri chronologique suit l\'horodatage, puis l\'identifiant en cas d\'égalité', () => {
    const triee = trierChronologiquement([
      operation({ id: 3, horodatageCreation: 2000 }),
      operation({ id: 1, horodatageCreation: 1000 }),
      operation({ id: 2, horodatageCreation: 1000 }),
      operation({ id: 4, horodatageCreation: 1500 }),
    ]);
    expect(triee.map((o) => o.id)).toEqual([1, 2, 4, 3]);
  });

  test('la déduplication par clé d\'idempotence conserve la plus ancienne occurrence', () => {
    const uniques = dedupliquerParCle([
      operation({ id: 2, cleIdempotence: 'col-A', horodatageCreation: 2000 }),
      operation({ id: 1, cleIdempotence: 'col-A', horodatageCreation: 1000 }),
      operation({ id: 3, cleIdempotence: 'col-B', horodatageCreation: 3000 }),
    ]);
    expect(uniques.map((o) => o.id)).toEqual([1, 3]);
  });

  test('le découpage en lots respecte le plafond et préserve l\'ordre chronologique', () => {
    const operations = Array.from({ length: 7 }, (_, indice) =>
      operation({ id: indice + 1, horodatageCreation: (indice + 1) * 100, cleIdempotence: `col-X-${indice}` }),
    );
    const lots = decouperEnLots(operations, 3);
    expect(lots.map((lot) => lot.length)).toEqual([3, 3, 1]);
    expect(lots.flat().map((o) => o.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // Plafond du contrat POST /synchronisation : 1 à 100 opérations.
    expect(decouperEnLots(operations, 100).length).toBe(1);
  });

  test('une opération de terrain reconnue (COLLECTE) est décodée et validée par le schéma partagé', () => {
    const decodee = decoderOperation(operation({}));
    expect(decodee).not.toBeNull();
    expect(decodee?.type).toBe('COLLECTE');
    expect(estOperationTerrain('COLLECTE')).toBe(true);
    expect(estOperationTerrain('DEMANDE')).toBe(false);
  });

  test('une charge hors contrat (type DEMANDE) est écartée mais jamais effacée', () => {
    const demande = operation({
      typeOperation: 'DEMANDE',
      cleIdempotence: 'dem-1000-0001',
      chargeJson: JSON.stringify({ domicileId: 'dom_1', quantiteEstimee: 2 }),
    });
    expect(decoderOperation(demande)).toBeNull();
    const separation = separerOperations([demande]);
    expect(separation.terrain).toHaveLength(0);
    expect(separation.horsContrat).toHaveLength(1);
    expect(separation.illisibles).toHaveLength(0);
  });

  test('une charge illisible (JSON corrompu) est signalée, jamais supprimée', () => {
    const corrompue = operation({ chargeJson: '{ceci n est pas du json' });
    expect(decoderOperation(corrompue)).toBeNull();
    const separation = separerOperations([corrompue]);
    expect(separation.illisibles).toHaveLength(1);
    expect(separation.terrain).toHaveLength(0);
  });

  test('la séparation classe tri + dédoublonnage : terrain, hors contrat, illisible', () => {
    const separation = separerOperations([
      operation({ id: 1, cleIdempotence: 'col-A', horodatageCreation: 100 }),
      operation({ id: 2, cleIdempotence: 'col-A', horodatageCreation: 50 }), // doublon, plus ancienne conservée
      operation({
        id: 3,
        cleIdempotence: 'dis-B',
        typeOperation: 'DISPONIBILITE',
        chargeJson: JSON.stringify({
          type: 'DISPONIBILITE',
          disponible: true,
          horodatageSaisie: new Date('2025-01-01T08:00:00Z').toISOString(),
        }),
        horodatageCreation: 200,
      }),
      operation({
        id: 4,
        cleIdempotence: 'dem-C',
        typeOperation: 'DEMANDE',
        chargeJson: JSON.stringify({ domicileId: 'dom_1' }),
        horodatageCreation: 300,
      }),
    ]);
    expect(separation.terrain.map((o) => o.cleIdempotence)).toEqual(['col-A', 'dis-B']);
    expect(separation.horsContrat.map((o) => o.cleIdempotence)).toEqual(['dem-C']);
    expect(separation.illisibles).toHaveLength(0);
  });

  test('la clé d\'idempotence est déterministe, préfixée et dans les bornes du contrat', () => {
    const premiere = construireCleIdempotence('col', 1_700_000_000_000, 1);
    const meme = construireCleIdempotence('col', 1_700_000_000_000, 1);
    expect(premiere).toBe(meme);
    expect(premiere).toMatch(/^col-1700000000000-0001$/);
    expect(premiere.length).toBeGreaterThanOrEqual(8);
    expect(premiere.length).toBeLessThanOrEqual(64);
    // Un préfixe sale est nettoyé, jamais injecté tel quel.
    expect(construireCleIdempotence('CO-L!', 1, 2)).toMatch(/^col-1-0002$/);
  });

  test('le compteur de tentatives est incrémenté sans muter l\'opération d\'origine', () => {
    const originelle = operation({ tentatives: 0 });
    const incrementee = incrementerTentatives([originelle])[0];
    expect(incrementee.tentatives).toBe(1);
    expect(originelle.tentatives).toBe(0);
  });
});
