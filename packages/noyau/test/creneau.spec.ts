import { Creneau, DUREE_MINIMALE_CRENEAU_MINUTES } from '../src/creneau';
import { CreneauInvalide } from '../src/erreurs';
import { HorlogeFixe } from '../src/horloge';

describe('Creneau', () => {
  const maintenant = new Date('2026-11-23T08:00:00Z');
  const horloge = new HorlogeFixe(maintenant);

  it('accepte un créneau futur de durée suffisante', () => {
    const creneau = Creneau.creer(
      new Date('2026-11-23T12:00:00Z'),
      new Date('2026-11-23T14:00:00Z'),
      horloge,
    );
    expect(creneau.dureeMinutes()).toBe(120);
    expect(creneau.contient(new Date('2026-11-23T13:00:00Z'))).toBe(true);
  });

  it('refuse un créneau passé, inversé ou trop court', () => {
    expect(() =>
      Creneau.creer(new Date('2026-11-23T07:00:00Z'), new Date('2026-11-23T09:00:00Z'), horloge),
    ).toThrow(CreneauInvalide);
    expect(() =>
      Creneau.creer(new Date('2026-11-23T12:00:00Z'), new Date('2026-11-23T11:00:00Z'), horloge),
    ).toThrow(CreneauInvalide);
    expect(() =>
      Creneau.creer(
        new Date('2026-11-23T12:00:00Z'),
        new Date('2026-11-23T12:15:00Z'),
        horloge,
      ),
    ).toThrow(CreneauInvalide);
    expect(DUREE_MINIMALE_CRENEAU_MINUTES).toBe(30);
  });
});
