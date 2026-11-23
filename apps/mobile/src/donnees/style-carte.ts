/* ---------------------------------------------------------------------------
 * Construction du style de carte Geoapify (raster) — fonctions PURES.
 * La clé publique Expo (EXPO_PUBLIC_GEOAPIFY_KEY) n'est JUNAIS codée en dur :
 * elle est lue à l'exécution et injectée dans l'URL des tuiles.
 *
 * Le même style (même URL de style) est utilisé par la carte ET par le pack
 * de tuiles hors ligne de MapLibre : les tuiles mises en cache servent ainsi
 * exactement celles que la carte affiche.
 * ------------------------------------------------------------------------- */

/** Clé publique Geoapify lue dans l'environnement Expo (jamais codée). */
export function lireCleGeoapify(): string {
  return process.env.EXPO_PUBLIC_GEOAPIFY_KEY ?? '';
}

/** URL des tuiles raster Geoapify, modèle {z}/{x}/{y} (schéma Mapbox). */
export function construireUrlTuiles(cleGeoapify: string): string {
  return `https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(cleGeoapify)}`;
}

/** Style raster minimal (JSON MapLibre) — construction déterministe
 *  (ordre des clés stable) afin que l'URL de style soit reproductible. */
export function construireStyleRaster(urlTuiles: string): Record<string, unknown> {
  return {
    version: 8,
    name: 'EcoCollecte Geoapify',
    sources: {
      geoapify: {
        type: 'raster',
        tiles: [urlTuiles],
        tileSize: 256,
        attribution: '(c) OpenStreetMap contributors, (c) Geoapify',
      },
    },
    layers: [
      { id: 'fond-geoapify', type: 'raster', source: 'geoapify' },
    ],
  };
}

/** URL de style encodée en données URI — consommable par MapView (styleURL)
 *  et par l'OfflineManager (createPack), garantissant l'identité du style. */
export function construireUrlStyle(urlTuiles: string): string {
  const style = construireStyleRaster(urlTuiles);
  return `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(style))}`;
}

/** Clé de cache du géocodage inverse (position arrondie à 4 décimales). */
export function cleGeocodage(latitude: number, longitude: number): string {
  return `geocode:${latitude.toFixed(4)},${longitude.toFixed(4)}`;
}
