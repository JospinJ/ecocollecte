'use client';

/*
 * Carte MapLibre GL de la console (tuiles raster Geoapify, clé lue
 * exclusivement dans NEXT_PUBLIC_GEOAPIFY_KEY — jamais codée en dur).
 *
 * La bibliothèque est chargée dynamiquement côté client uniquement : aucune
 * référence à « window » n'est exécutée pendant le rendu serveur.
 *
 * Fonctions :
 *  - afficher des marqueurs colorés (demandes, collecteurs) ;
 *  - afficher les polygones de limites des quartiers ;
 *  - tracer un polygone au clic (création de quartier) avec fermeture
 *    automatique de l'anneau au moment de l'envoi.
 *
 * Sans clé Geoapify, la carte reste fonctionnelle sur les tuiles publiques
 * OpenStreetMap (mode dégradé, signalé à l'écran).
 */

import { useEffect, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Map as CarteMapLibre, Marker, SourceSpecification } from 'maplibre-gl';

export interface MarqueurCarte {
  id: string;
  latitude: number;
  longitude: number;
  /** Couleur du point (hexadécimal) ; bleu primaire par défaut. */
  couleur?: string;
  /** Libellé affiché dans la popup au clic. */
  libelle?: string;
}

export interface PolygoneCarte {
  id: string;
  /** Anneau de sommets [longitude, latitude]. */
  anneau: [number, number][];
  couleurTrait?: string;
  couleurFond?: string;
  opaciteFond?: number;
}

export interface PropsCarte {
  /** Centre initial [longitude, latitude] — Yaoundé VI par défaut. */
  centre?: [number, number];
  zoom?: number;
  marqueurs?: MarqueurCarte[];
  polygones?: PolygoneCarte[];
  /** Sommets du tracé en cours [longitude, latitude]. */
  sommetsTrace?: [number, number][];
  /** Vrai en mode tracé : le curseur devient une croix. */
  modeTrace?: boolean;
  /** Appelé à chaque clic sur la carte (ajout d'un sommet de tracé). */
  surClic?: (position: { longitude: number; latitude: number }) => void;
  className?: string;
}

const CENTRE_YAOUNDE: [number, number] = [11.4705, 3.837];

/** Ferme l'anneau GeoJSON (premier sommet répété en dernier). */
function fermerAnneau(anneau: [number, number][]): [number, number][] {
  if (anneau.length === 0) {
    return anneau;
  }
  const premier = anneau[0];
  const dernier = anneau[anneau.length - 1];
  return premier[0] === dernier[0] && premier[1] === dernier[1] ? anneau : [...anneau, premier];
}

export function Carte({
  centre = CENTRE_YAOUNDE,
  zoom = 13,
  marqueurs = [],
  polygones = [],
  sommetsTrace = [],
  modeTrace = false,
  surClic,
  className = 'h-96',
}: PropsCarte) {
  const conteneur = useRef<HTMLDivElement | null>(null);
  const carte = useRef<CarteMapLibre | null>(null);
  const maplibre = useRef<typeof import('maplibre-gl') | null>(null);
  const marqueursPoses = useRef<Marker[]>([]);
  const chargee = useRef(false);
  const [prete, setPrete] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  /* Dernières données reçues — le redessin s'y réfère, y compris au « load ». */
  const donnees = useRef({ marqueurs, polygones, sommetsTrace });
  const surClicCourant = useRef(surClic);
  useEffect(() => {
    surClicCourant.current = surClic;
  }, [surClic]);
  useEffect(() => {
    donnees.current = { marqueurs, polygones, sommetsTrace };
  }, [marqueurs, polygones, sommetsTrace]);

  function retirerCalques(instance: CarteMapLibre, id: string): void {
    for (const suffixe of ['-fond', '-trait']) {
      if (instance.getLayer(`${id}${suffixe}`)) {
        instance.removeLayer(`${id}${suffixe}`);
      }
    }
    if (instance.getSource(id)) {
      instance.removeSource(id);
    }
  }

  /** Redessine marqueurs, polygones et tracé sur la carte chargée. */
  function redessiner(): void {
    const instance = carte.current;
    const module = maplibre.current;
    if (!instance || !module || !chargee.current) {
      return;
    }

    /* Marqueurs : volumes de la console modestes, remplacement complet. */
    for (const marqueur of marqueursPoses.current) {
      marqueur.remove();
    }
    marqueursPoses.current = donnees.current.marqueurs.map((point) => {
      const element = document.createElement('div');
      element.className = 'ecocollecte-point';
      element.style.backgroundColor = point.couleur ?? '#1F4E79';
      if (point.libelle) {
        element.title = point.libelle;
      }
      const marqueur = new module.Marker({ element }).setLngLat([point.longitude, point.latitude]);
      if (point.libelle) {
        marqueur.setPopup(new module.Popup({ offset: 14 }).setText(point.libelle));
      }
      return marqueur.addTo(instance);
    });

    /* Polygones de quartiers : une source GeoJSON par zone. */
    for (const zone of donnees.current.polygones) {
      const id = `zone-${zone.id}`;
      retirerCalques(instance, id);
      instance.addSource(id, {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [fermerAnneau(zone.anneau)],
          },
        },
      });
      instance.addLayer({
        id: `${id}-fond`,
        type: 'fill',
        source: id,
        paint: {
          'fill-color': zone.couleurFond ?? '#1F4E79',
          'fill-opacity': zone.opaciteFond ?? 0.1,
        },
      });
      instance.addLayer({
        id: `${id}-trait`,
        type: 'line',
        source: id,
        paint: {
          'line-color': zone.couleurTrait ?? '#1F4E79',
          'line-width': 2,
        },
      });
    }

    /* Tracé en cours : ligne brisée + aperçu de l'aire (ambre #F59E0B). */
    retirerCalques(instance, 'trace');
    if (donnees.current.sommetsTrace.length >= 2) {
      instance.addSource('trace', {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry:
            donnees.current.sommetsTrace.length >= 3
              ? {
                  type: 'Polygon',
                  coordinates: [fermerAnneau(donnees.current.sommetsTrace)],
                }
              : {
                  type: 'LineString',
                  coordinates: donnees.current.sommetsTrace,
                },
        },
      });
      if (donnees.current.sommetsTrace.length >= 3) {
        instance.addLayer({
          id: 'trace-fond',
          type: 'fill',
          source: 'trace',
          paint: { 'fill-color': '#F59E0B', 'fill-opacity': 0.18 },
        });
      }
      instance.addLayer({
        id: 'trace-trait',
        type: 'line',
        source: 'trace',
        paint: { 'line-color': '#F59E0B', 'line-width': 2.5, 'line-dasharray': [2, 1] },
      });
    }
  }

  useEffect(() => {
    redessiner();
  }, [marqueurs, polygones, sommetsTrace]);

  /* Chargement unique de la carte au montage. */
  useEffect(() => {
    let annule = false;
    void (async () => {
      try {
        const module = await import('maplibre-gl');
        if (annule || !conteneur.current) {
          return;
        }
        maplibre.current = module;
        const cleGeoapify = process.env.NEXT_PUBLIC_GEOAPIFY_KEY;
        const nomSource = cleGeoapify ? 'geoapify' : 'openstreetmap';
        const sources: Record<string, SourceSpecification> = cleGeoapify
          ? {
              geoapify: {
                type: 'raster',
                tiles: [`https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${cleGeoapify}`],
                tileSize: 256,
                attribution: 'Données (c) les contributeurs OpenStreetMap — tuiles Geoapify',
              },
            }
          : {
              openstreetmap: {
                type: 'raster',
                tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
                tileSize: 256,
                attribution:
                  'Données (c) les contributeurs OpenStreetMap — mode dégradé (clé Geoapify absente)',
              },
            };
        const instance = new module.Map({
          container: conteneur.current,
          style: {
            version: 8,
            glyphs: 'https://fonts.openmaptiles.org/{fontstack}/{range}.pbf',
            sources,
            layers: [{ id: 'fond', type: 'raster', source: nomSource }],
          },
          center: centre,
          zoom,
        });
        carte.current = instance;
        instance.on('load', () => {
          chargee.current = true;
          setPrete(true);
          redessiner();
        });
        instance.on('click', (evenement) => {
          surClicCourant.current?.({
            longitude: evenement.lngLat.lng,
            latitude: evenement.lngLat.lat,
          });
        });
      } catch {
        if (!annule) {
          setErreur("La carte n'a pas pu être initialisée (bibliothèque MapLibre indisponible).");
        }
      }
    })();
    return () => {
      annule = true;
      for (const marqueur of marqueursPoses.current) {
        marqueur.remove();
      }
      marqueursPoses.current = [];
      carte.current?.remove();
      carte.current = null;
      chargee.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={`relative overflow-hidden rounded-lg border border-slate-200 ${className}`}>
      <div
        ref={conteneur}
        className={`h-full w-full ${modeTrace ? 'ecocollecte-trace' : ''}`}
        role="application"
        aria-label="Carte des collectes et des quartiers"
      />
      {!prete && !erreur ? (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-200/70 text-sm text-slate-600">
          Chargement de la carte…
        </div>
      ) : null}
      {erreur ? (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100/90 p-4 text-center text-sm text-red-700">
          {erreur}
        </div>
      ) : null}
      {!process.env.NEXT_PUBLIC_GEOAPIFY_KEY && prete ? (
        <p className="absolute bottom-1 left-1 rounded bg-white/85 px-2 py-0.5 text-[10px] text-slate-500">
          Mode dégradé : tuiles OpenStreetMap (renseignez NEXT_PUBLIC_GEOAPIFY_KEY pour Geoapify)
        </p>
      ) : null}
    </div>
  );
}
