/* ---------------------------------------------------------------------------
 * Substitut web de @maplibre/maplibre-react-native (alias Metro, plateforme
 * web uniquement). La carte web passe par Carte.web.tsx ; seul le cache de
 * tuiles hors ligne est sollicité ailleurs : le navigateur gère son propre
 * cache HTTP, la création de pack est donc sans effet.
 * ------------------------------------------------------------------------- */

const MapLibreGL = {
  offlineManager: {
    async createPack(): Promise<void> {},
  },
};

export default MapLibreGL;
