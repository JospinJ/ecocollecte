/**
 * Ports de la transversale géolocalisation.
 * Toute la cartographie passe par le port ServiceCartographie : changer de
 * fournisseur ne doit toucher qu'un adaptateur (exigence du cahier des charges).
 */

export const SERVICE_GEOMETRIE = Symbol('SERVICE_GEOMETRIE');
export const SERVICE_CARTOGRAPHIE = Symbol('SERVICE_CARTOGRAPHIE');

export interface LibelleAdresse {
  libelle: string;
}

export interface Itineraire {
  distanceMetres: number;
  dureeSecondes: number;
  points: Array<[number, number]>;
}

export type ProfilItineraire = 'drive' | 'walk';

export interface ServiceCartographie {
  /**
   * Géocodage inverse : libellé lisible d'une position GPS.
   * Les résultats sont mis en cache (quota gratuit Geoapify : ~3 000 requêtes/jour).
   */
  libelle(position: { latitude: number; longitude: number }): Promise<string | null>;

  /**
   * Routage (profils « drive » et « walk »).
   * Le cahier des charges impose de n'appeler le routage qu'au démarrage d'une
   * mission, jamais à chaque rafraîchissement de position : le cache est assumé.
   */
  itineraire(
    depart: { latitude: number; longitude: number },
    arrivee: { latitude: number; longitude: number },
    profil: ProfilItineraire,
  ): Promise<Itineraire | null>;

  /** URL d'une carte statique (vignettes de rapports et d'exports). */
  vignetteUrl(parametres: {
    centre?: { latitude: number; longitude: number };
    largeur?: number;
    hauteur?: number;
    zoom?: number;
    marqueurs?: Array<{ latitude: number; longitude: number; couleur?: string }>;
  }): string;
}
