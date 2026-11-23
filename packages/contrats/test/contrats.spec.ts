import {
  InscriptionSchema,
  CreationDemandeSchema,
  LotSynchronisationSchema,
  RappelOperateurSchema,
  PolygoneSchema,
  CreationQuartierSchema,
  PositionSchema,
  TelephoneSchema,
} from '../src';

describe('Contrats partagés', () => {
  it('valide une inscription complète et rejette un rôle interdit', () => {
    expect(
      InscriptionSchema.safeParse({
        nom: 'Ngo Mballa',
        telephone: '690123456',
        motDePasse: 'secret123',
        role: 'MENAGE',
      }).success,
    ).toBe(true);
    expect(
      InscriptionSchema.safeParse({
        nom: 'Admin',
        telephone: '690123456',
        motDePasse: 'secret123',
        role: 'ADMINISTRATEUR',
      }).success,
    ).toBe(false);
  });

  it('valide une création de demande et rejette un créneau absent pour une demande non immédiate', () => {
    const base = { domicileId: 'dom_1', quantiteEstimee: 3 };
    expect(
      CreationDemandeSchema.safeParse({
        ...base,
        creneau: { debut: '2026-11-23T12:00:00Z', fin: '2026-11-23T14:00:00Z' },
      }).success,
    ).toBe(true);
    expect(CreationDemandeSchema.safeParse({ ...base, immediate: true }).success).toBe(true);
    expect(
      CreationDemandeSchema.safeParse({ ...base, quantiteEstimee: 0 }).success,
    ).toBe(false);
  });

  it('valide un lot de synchronisation avec clé d’idempotence', () => {
    expect(
      LotSynchronisationSchema.safeParse({
        operations: [
          {
            cle: 'abc12345',
            type: 'COLLECTE',
            demandeId: 'dem_1',
            quantiteReelle: 4,
            horodatageSaisie: '2026-11-23T07:00:00Z',
            position: { latitude: 3.848, longitude: 11.502, precision: 12 },
          },
        ],
      }).success,
    ).toBe(true);
  });

  it('valide le rappel d’un opérateur de paiement', () => {
    expect(
      RappelOperateurSchema.safeParse({
        reference: 'SIM-8f21',
        statut: 'CONFIRME',
        horodatage: '2026-11-23T08:31:00Z',
      }).success,
    ).toBe(true);
    expect(
      RappelOperateurSchema.safeParse({ reference: 'SIM-8f21', statut: 'INCONNU' }).success,
    ).toBe(false);
  });

  it('valide un polygone de quartier et la création associée', () => {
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
    expect(PolygoneSchema.safeParse(polygone).success).toBe(true);
    expect(
      CreationQuartierSchema.safeParse({ nom: 'Biyem-Assi', limites: polygone }).success,
    ).toBe(true);
  });

  it('normalise la validation de position et de téléphone partagée', () => {
    expect(
      PositionSchema.safeParse({ latitude: 3.848, longitude: 11.502, precision: 15 }).success,
    ).toBe(true);
    expect(TelephoneSchema.safeParse('+237690123456').success).toBe(true);
    expect(TelephoneSchema.safeParse('+33612345678').success).toBe(false);
  });
});
