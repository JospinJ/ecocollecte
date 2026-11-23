import { Position, PRECISION_MAX_METRES } from '../src/position';
import { PrecisionInsuffisante, PositionInvalide } from '../src/erreurs';

describe('Position', () => {
  const yaounde = { lat: 3.848, lon: 11.502 };

  it('accepte une position valide et refuse les coordonnées hors plage', () => {
    expect(Position.creer(yaounde.lat, yaounde.lon, 10).latitude).toBeCloseTo(yaounde.lat);
    expect(() => Position.creer(95, 11.5, 10)).toThrow(PositionInvalide);
    expect(() => Position.creer(3.8, 200, 10)).toThrow(PositionInvalide);
  });

  it('refuse une précision supérieure au seuil admis sans confirmation, l’accepte avec', () => {
    expect(() => Position.creer(yaounde.lat, yaounde.lon, PRECISION_MAX_METRES + 1)).toThrow(
      PrecisionInsuffisante,
    );
    const confirmee = Position.creer(yaounde.lat, yaounde.lon, PRECISION_MAX_METRES + 1, {
      confirmePrecisionFaible: true,
    });
    expect(confirmee.precision).toBeGreaterThan(PRECISION_MAX_METRES);
  });

  it('calcule une distance plausible entre deux points de Yaoundé', () => {
    const domicile = Position.creer(3.848, 11.502, 5);
    const collecteur = Position.creer(3.85, 11.505, 5);
    const distance = domicile.distanceVers(collecteur);
    expect(distance).toBeGreaterThan(200);
    expect(distance).toBeLessThan(1000);
    expect(domicile.distanceVers(domicile)).toBe(0);
  });
});
