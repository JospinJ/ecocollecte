import MapLibreGL from '@maplibre/maplibre-react-native';
import type { ReponseItineraire } from './client-api';

/* ---------------------------------------------------------------------------
 * Cartographie mobile — adaptateur Geoapify derrière un port unique
 * (ServiceCartographieMobile), conformément à la section 5 du cahier des
 * charges : changer de fournisseur ne toucherait que ce fichier.
 *
 * Économies de quota (plan gratuit ≈ 3 000 crédits/jour, 5 requêtes/s) :
 *  - les TUILES du quartier sont mises en cache via l'OfflineManager au
 *    premier passage (pack de tuiles pour les limites du quartier) ;
 *  - les GÉOCODAGES INVERSE sont mémorisés en base locale (parametres) ;
 *  - le ROUTAGE n'est appelé qu'au démarrage d'une mission, via l'API
 *    (GET /missions/:id/itineraire), jamais à chaque rafraîchissement.
 * ------------------------------------------------------------------------- */

/** Limites du quartier (boîte englobante, degrés décimaux). */
export interface LimitesQuartier {
  ouest: number;
  sud: number;
  est: number;
  nord: number;
}

/** Port de lecture/écriture des paramètres locaux (cache géocodage). */
export interface PortParametresCarte {
  lire(cle: string): Promise<string | null>;
  ecrire(cle: string, valeur: string): Promise<void>;
}

/** Port d'itinéraire côté API (routage réservé au démarrage de mission). */
export interface PortItineraireMission {
  itineraireMission(demandeId: string): Promise<ReponseItineraire>;
}

export class ServiceCartographieMobile {
  private readonly cleGeoapify: string;
  private readonly parametres: PortParametresCarte;
  private readonly itineraireApi: PortItineraireMission;
  private packsLances = new Set<string>();

  constructor(dependances: {
    parametres: PortParametresCarte;
    itineraireApi: PortItineraireMission;
    cleGeoapify?: string;
  }) {
    this.parametres = dependances.parametres;
    this.itineraireApi = dependances.itineraireApi;
    this.cleGeoapify = dependances.cleGeoapify ?? process.env.EXPO_PUBLIC_GEOAPIFY_KEY ?? '';
  }

  /** La clé Geoapify est-elle configurée ? Sinon la carte reste vierge. */
  tuilesDisponibles(): boolean {
    return this.cleGeoapify.length > 0;
  }

  /**
   * Mise en cache des tuiles du quartier (pack OfflineManager), appelée au
   * PREMIER passage dans le quartier : la carte reste utilisable hors ligne.
   * Idempotente localement : un pack déjà lancé n'est pas relancé.
   */
  async preparerCacheQuartier(nom: string, limites: LimitesQuartier): Promise<void> {
    const identifiant = `${nom}-${limites.ouest.toFixed(3)}-${limites.sud.toFixed(3)}`;
    if (this.packsLances.has(identifiant)) {
      return;
    }
    this.packsLances.add(identifiant);
    if (!this.tuilesDisponibles()) {
      return;
    }
    const urlTuiles = `https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(this.cleGeoapify)}`;
    const style = {
      version: 8,
      sources: {
        geoapify: {
          type: 'raster',
          tiles: [urlTuiles],
          tileSize: 256,
          attribution: '(c) OpenStreetMap contributors, (c) Geoapify',
        },
      },
      layers: [{ id: 'fond-geoapify', type: 'raster', source: 'geoapify' }],
    };
    try {
      await MapLibreGL.offlineManager.createPack(
        {
          name: identifiant,
          styleURL: `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(style))}`,
          bounds: [
            [limites.est, limites.nord],
            [limites.ouest, limites.sud],
          ],
          minZoom: 13,
          maxZoom: 17,
        },
        () => undefined,
        () => {
          this.packsLances.delete(identifiant);
        },
      );
    } catch {
      // Meilleur effort : l'échec de cache n'entrave jamais la tournée.
      this.packsLances.delete(identifiant);
    }
  }

  /**
   * Géocodage inverse avec cache local (table parametres) : chaque position
   * arrondie n'est géocodée qu'une seule fois sur l'appareil.
   */
  async geocoderInverse(position: { latitude: number; longitude: number }): Promise<string | null> {
    const arrondie = {
      latitude: Number(position.latitude.toFixed(4)),
      longitude: Number(position.longitude.toFixed(4)),
    };
    const cle = `geocode:${arrondie.latitude},${arrondie.longitude}`;
    const enCache = await this.parametres.lire(cle);
    if (enCache) {
      return enCache;
    }
    if (!this.tuilesDisponibles()) {
      return null;
    }
    try {
      const reponse = await fetch(
        `https://api.geoapify.com/v1/geocode/reverse?lat=${arrondie.latitude}&lon=${arrondie.longitude}&apiKey=${encodeURIComponent(this.cleGeoapify)}`,
      );
      if (!reponse.ok) {
        return null;
      }
      const corps = (await reponse.json()) as {
        features?: Array<{ properties?: { formatted?: string } }>;
      };
      const libelle = corps.features?.[0]?.properties?.formatted ?? null;
      if (libelle) {
        await this.parametres.ecrire(cle, libelle);
      }
      return libelle;
    } catch {
      return null;
    }
  }

  /**
   * Itinéraire d'une mission — UNIQUEMENT au démarrage d'une mission :
   * délègue à l'API (GET /missions/:id/itineraire), jamais au rafraîchissement
   * de position, pour tenir dans le quota gratuit Geoapify.
   */
  async itinerairePourMission(demandeId: string): Promise<ReponseItineraire> {
    return this.itineraireApi.itineraireMission(demandeId);
  }
}
