import { PositionInvalide, PrecisionInsuffisante } from './erreurs';

/** Précision maximale admise, en mètres, sans confirmation explicite de l'usager. */
export const PRECISION_MAX_METRES = 100;

/**
 * Position géographique immuable : latitude, longitude, précision en mètres.
 * Porte le calcul de distance (haversine) utilisé partout (écart collecte/domicile,
 * tri des missions par proximité, suivi temps réel).
 */
export class Position {
  private constructor(
    readonly latitude: number,
    readonly longitude: number,
    readonly precision: number,
  ) {
    Object.freeze(this);
  }

  static creer(
    latitude: number,
    longitude: number,
    precision: number,
    options?: { confirmePrecisionFaible?: boolean },
  ): Position {
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      throw new PositionInvalide('latitude hors des plages [-90, 90]');
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      throw new PositionInvalide('longitude hors des plages [-180, 180]');
    }
    if (!Number.isFinite(precision) || precision < 0) {
      throw new PositionInvalide('précision négative ou non définie');
    }
    if (precision > PRECISION_MAX_METRES && !options?.confirmePrecisionFaible) {
      throw new PrecisionInsuffisante(Math.round(precision));
    }
    return new Position(latitude, longitude, precision);
  }

  /** Distance en mètres vers une autre position (formule de haversine). */
  distanceVers(autre: Position): number {
    const R = 6371000;
    const rad = Math.PI / 180;
    const dLat = (autre.latitude - this.latitude) * rad;
    const dLon = (autre.longitude - this.longitude) * rad;
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(this.latitude * rad) * Math.cos(autre.latitude * rad) * Math.sin(dLon / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(a)));
  }

  egale(autre: Position): boolean {
    return this.latitude === autre.latitude && this.longitude === autre.longitude;
  }

  versChaine(): string {
    return `${this.latitude.toFixed(5)},${this.longitude.toFixed(5)}`;
  }
}
