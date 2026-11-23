import { StyleSheet, Text, View } from 'react-native';
import MapLibreGL from '@maplibre/maplibre-react-native';
import { useTranslation } from 'react-i18next';
import { construireUrlStyle, construireUrlTuiles, lireCleGeoapify } from '../donnees/style-carte';

/* ---------------------------------------------------------------------------
 * Carte MapLibre + tuiles raster Geoapify — le style est construit par les
 * fonctions pures de ../donnees/style-carte : la clé publique
 * EXPO_PUBLIC_GEOAPIFY_KEY n'est JAMAIS codée en dur. Sans clé configurée,
 * la carte affiche un encart explicatif (l'application reste utilisable).
 *
 * Les tuiles du quartier sont mises en cache par le ServiceCartographieMobile
 * (pack hors ligne de MapLibre) : la carte reste consultable sans réseau.
 * ------------------------------------------------------------------------- */

/** Marqueur simple : position, libellé facultatif, accent visuel. */
export interface MarqueurCarte {
  id: string;
  latitude: number;
  longitude: number;
  libelle?: string;
  /** Vrai = marqueur principal (domicile, mission), faux = secondaire. */
  principal?: boolean;
}

interface PropsCarte {
  centre?: { latitude: number; longitude: number };
  marqueurs: MarqueurCarte[];
  /** Tracé d'itinéraire : points GeoJSON [longitude, latitude]. */
  trace?: Array<[number, number]>;
  hauteur?: number;
  zoom?: number;
}

/** Centre par défaut : arrondissement de Yaoundé VI (siège de la commune). */
export const CENTRE_PAR_DEFAUT = { latitude: 3.848, longitude: 11.502 };

export function Carte({ centre, marqueurs, trace, hauteur = 220, zoom = 15 }: PropsCarte) {
  const { t } = useTranslation();
  const cle = lireCleGeoapify();

  if (!cle) {
    return (
      <View style={[styles.attente, { height: hauteur }]}>
        <Text style={styles.texteAttente}>{t('carte.tuilesIndisponibles')}</Text>
      </View>
    );
  }

  const centreEffectif =
    centre ??
    (marqueurs.length > 0
      ? { latitude: marqueurs[0].latitude, longitude: marqueurs[0].longitude }
      : CENTRE_PAR_DEFAUT);

  return (
    <View style={[styles.conteneur, { height: hauteur }]}>
      <MapLibreGL.MapView style={styles.carte} mapStyle={construireUrlStyle(construireUrlTuiles(cle))}>
        <MapLibreGL.Camera
          centerCoordinate={[centreEffectif.longitude, centreEffectif.latitude]}
          zoomLevel={zoom}
          animationDuration={400}
        />
        {marqueurs.map((marqueur) => (
          <MapLibreGL.MarkerView
            key={marqueur.id}
            id={marqueur.id}
            coordinate={[marqueur.longitude, marqueur.latitude]}
            anchor={{ x: 0.5, y: 0.5 }}
          >
            <View style={marqueur.principal ? styles.pointPrincipal : styles.pointSecondaire}>
              {marqueur.libelle ? <Text style={styles.libelleMarqueur}>{marqueur.libelle}</Text> : null}
            </View>
          </MapLibreGL.MarkerView>
        ))}
        {trace && trace.length > 1 ? (
          <MapLibreGL.ShapeSource
            id="source-itineraire"
            shape={{
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: trace },
            }}
          >
            <MapLibreGL.LineLayer
              id="couche-itineraire"
              style={{ lineColor: '#1F4E79', lineWidth: 4 }}
            />
          </MapLibreGL.ShapeSource>
        ) : null}
      </MapLibreGL.MapView>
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
  carte: { flex: 1 },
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
  pointPrincipal: {
    backgroundColor: '#1F4E79',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
  },
  pointSecondaire: {
    backgroundColor: '#2E7D32',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: '#FFFFFF',
    alignItems: 'center',
  },
  libelleMarqueur: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
});
