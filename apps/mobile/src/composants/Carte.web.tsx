/// <reference lib="dom" />
import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useTranslation } from 'react-i18next';
import { construireStyleRaster, construireUrlTuiles, lireCleGeoapify } from '../donnees/style-carte';

/* ---------------------------------------------------------------------------
 * Variante web de la carte (Expo web) : MapLibre GL JS remplace le SDK natif
 * @maplibre/maplibre-react-native, indisponible dans le navigateur. Mêmes
 * props et même style raster Geoapify que Carte.tsx.
 * ------------------------------------------------------------------------- */

export interface MarqueurCarte {
  id: string;
  latitude: number;
  longitude: number;
  libelle?: string;
  principal?: boolean;
}

interface PropsCarte {
  centre?: { latitude: number; longitude: number };
  marqueurs: MarqueurCarte[];
  trace?: Array<[number, number]>;
  hauteur?: number;
  zoom?: number;
}

export const CENTRE_PAR_DEFAUT = { latitude: 3.848, longitude: 11.502 };

export function Carte({ centre, marqueurs, trace, hauteur = 220, zoom = 15 }: PropsCarte) {
  const { t } = useTranslation();
  const cle = lireCleGeoapify();
  const conteneur = useRef<HTMLDivElement | null>(null);

  const centreEffectif =
    centre ??
    (marqueurs.length > 0
      ? { latitude: marqueurs[0].latitude, longitude: marqueurs[0].longitude }
      : CENTRE_PAR_DEFAUT);

  useEffect(() => {
    if (!cle || !conteneur.current) {
      return;
    }
    const carte = new maplibregl.Map({
      container: conteneur.current,
      style: construireStyleRaster(construireUrlTuiles(cle)) as unknown as maplibregl.StyleSpecification,
      center: [centreEffectif.longitude, centreEffectif.latitude],
      zoom,
    });
    for (const marqueur of marqueurs) {
      const element = document.createElement('div');
      Object.assign(element.style, {
        background: marqueur.principal ? '#1F4E79' : '#2E7D32',
        color: '#FFFFFF',
        border: '2px solid #FFFFFF',
        borderRadius: '8px',
        padding: marqueur.libelle ? '3px 7px' : '6px',
        fontSize: '11px',
        fontWeight: '600',
        fontFamily: 'sans-serif',
      });
      element.textContent = marqueur.libelle ?? '';
      new maplibregl.Marker({ element }).setLngLat([marqueur.longitude, marqueur.latitude]).addTo(carte);
    }
    if (trace && trace.length > 1) {
      carte.on('load', () => {
        carte.addSource('source-itineraire', {
          type: 'geojson',
          data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: trace } },
        });
        carte.addLayer({
          id: 'couche-itineraire',
          type: 'line',
          source: 'source-itineraire',
          paint: { 'line-color': '#1F4E79', 'line-width': 4 },
        });
      });
    }
    return () => carte.remove();
  }, [cle, centreEffectif.latitude, centreEffectif.longitude, zoom, JSON.stringify(marqueurs), JSON.stringify(trace)]);

  if (!cle) {
    return (
      <View style={[styles.attente, { height: hauteur }]}>
        <Text style={styles.texteAttente}>{t('carte.tuilesIndisponibles')}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.conteneur, { height: hauteur }]}>
      <div ref={conteneur} style={{ width: '100%', height: '100%' }} />
    </View>
  );
}

const styles = StyleSheet.create({
  conteneur: {
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#B0BEC5',
    marginVertical: 8,
  },
  attente: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#B0BEC5',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
    padding: 12,
    backgroundColor: '#ECEFF1',
  },
  texteAttente: { color: '#455A64', textAlign: 'center', fontSize: 14 },
});
