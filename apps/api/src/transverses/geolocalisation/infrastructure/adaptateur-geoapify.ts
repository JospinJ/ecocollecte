import type { Itineraire, ProfilItineraire, ServiceCartographie } from '../domaine/ports';

type Recuperation = (url: string) => Promise<Response>;

/**
 * Adaptateur Geoapify — SEUL endroit du projet qui connaît le fournisseur.
 * La clé vient de GEOAPIFY_API_KEY (serveur) : aucune clé codée en dur.
 *
 * Économies de quota (plan gratuit ≈ 3 000 crédits/jour, 5 requêtes/s) :
 *  - géocodage inverse : cache mémoire par position arrondie (4 décimales) ;
 *  - routage : cache par paire de positions arrondies (3 décimales) ;
 *  - n'est appelé qu'au démarrage d'une mission par le cas d'utilisation dédié.
 */
export class AdaptateurGeoapify implements ServiceCartographie {
  private cacheLibelles = new Map<string, string>();
  private cacheItineraires = new Map<string, Itineraire>();

  constructor(
    private readonly cleApi: string,
    private readonly recuperer: Recuperation = (url) => fetch(url),
    private readonly racine = 'https://api.geoapify.com',
  ) {}

  async libelle(position: { latitude: number; longitude: number }): Promise<string | null> {
    const cle = `${position.latitude.toFixed(4)},${position.longitude.toFixed(4)}`;
    const enCache = this.cacheLibelles.get(cle);
    if (enCache) {
      return enCache;
    }
    if (!this.cleApi) {
      return null;
    }
    const reponse = await this.recuperer(
      `${this.racine}/v1/geocode/reverse?lat=${position.latitude}&lon=${position.longitude}&apiKey=${this.cleApi}`,
    );
    if (!reponse.ok) {
      return null;
    }
    const corps = (await reponse.json()) as {
      features?: Array<{ properties?: { formatted?: string } }>;
    };
    const libelle = corps.features?.[0]?.properties?.formatted ?? null;
    if (libelle) {
      this.cacheLibelles.set(cle, libelle);
    }
    return libelle;
  }

  async itineraire(
    depart: { latitude: number; longitude: number },
    arrivee: { latitude: number; longitude: number },
    profil: ProfilItineraire,
  ): Promise<Itineraire | null> {
    const cle = [
      depart.latitude.toFixed(3),
      depart.longitude.toFixed(3),
      arrivee.latitude.toFixed(3),
      arrivee.longitude.toFixed(3),
      profil,
    ].join('|');
    const enCache = this.cacheItineraires.get(cle);
    if (enCache) {
      return enCache;
    }
    if (!this.cleApi) {
      return null;
    }
    const reponse = await this.recuperer(
      `${this.racine}/v1/routing?waypoints=${depart.latitude},${depart.longitude}|${arrivee.latitude},${arrivee.longitude}&mode=${profil}&apiKey=${this.cleApi}`,
    );
    if (!reponse.ok) {
      return null;
    }
    const corps = (await reponse.json()) as {
      features?: Array<{
        properties?: { distance?: number; time?: number };
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    const principale = corps.features?.[0];
    if (!principale?.properties?.distance) {
      return null;
    }
    const itineraire: Itineraire = {
      distanceMetres: Math.round(principale.properties.distance),
      dureeSecondes: Math.round(principale.properties.time ?? 0),
      points: principale.geometry?.coordinates ?? [],
    };
    this.cacheItineraires.set(cle, itineraire);
    return itineraire;
  }

  vignetteUrl(parametres: {
    centre?: { latitude: number; longitude: number };
    largeur?: number;
    hauteur?: number;
    zoom?: number;
    marqueurs?: Array<{ latitude: number; longitude: number; couleur?: string }>;
  }): string {
    const parametresUrl = new URLSearchParams({
      style: 'osm-carto',
      width: String(parametres.largeur ?? 400),
      height: String(parametres.hauteur ?? 240),
      zoom: String(parametres.zoom ?? 14),
    });
    if (parametres.centre) {
      parametresUrl.set('center', `${parametres.centre.longitude},${parametres.centre.latitude}`);
    }
    for (const marqueur of parametres.marqueurs ?? []) {
      const couleur = marqueur.couleur ?? '%231F4E79';
      parametresUrl.append(
        'marker',
        `lonlat:${marqueur.longitude},${marqueur.latitude}|color:${couleur}|type:circle`,
      );
    }
    return `https://maps.geoapify.com/v1/staticmap?${parametresUrl.toString()}&apiKey=${this.cleApi}`;
  }
}
