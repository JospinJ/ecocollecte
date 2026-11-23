/**
 * Géométrie plane — aucun appel externe, aucune dépendance.
 * Utilisée par les modules métier pour l'appartenance à un quartier et les
 * distances (repli déterministe des requêtes spatiales PostGIS, et socle des tests).
 */

export interface Geometrie {
  /** Appartenance d'un point à un polygone (anneau extérieur GeoJSON, [lon, lat]). */
  pointDansPolygone(latitude: number, longitude: number, polygone: number[][]): boolean;
  /** Distance en mètres entre deux points (haversine). */
  distanceMetres(
    a: { latitude: number; longitude: number },
    b: { latitude: number; longitude: number },
  ): number;
}

/** Implémentation de référence : lancer de rayon (ray casting). */
export class GeometriePlane implements Geometrie {
  pointDansPolygone(latitude: number, longitude: number, polygone: number[][]): boolean {
    if (!polygone || polygone.length < 3) {
      return false;
    }
    let dedans = false;
    for (let i = 0, j = polygone.length - 1; i < polygone.length; j = i++) {
      const xi = polygone[i][0];
      const yi = polygone[i][1];
      const xj = polygone[j][0];
      const yj = polygone[j][1];
      const coupe =
        yi > latitude !== yj > latitude &&
        longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi;
      if (coupe) {
        dedans = !dedans;
      }
    }
    return dedans;
  }

  distanceMetres(
    a: { latitude: number; longitude: number },
    b: { latitude: number; longitude: number },
  ): number {
    const R = 6371000;
    const rad = Math.PI / 180;
    const dLat = (b.latitude - a.latitude) * rad;
    const dLon = (b.longitude - a.longitude) * rad;
    const sinus =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(sinus)));
  }
}
