import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import * as Localisation from 'expo-location';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Bouton } from '../../src/composants/Bouton';
import { DemandePermission } from '../../src/composants/DemandePermission';
import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession } from '../../src/etat/magasins';
import { sauvegarderMissions } from '../../src/donnees/conteneur';
import {
  recalculerDistances,
  trierMissionsParCreneauPuisProximite,
} from '../../src/domaine/tri';
import { estErreurReseau } from '../../src/domaine/erreurs';
import type { MissionDTO } from '@ecocollecte/contrats';
import type { LigneMission } from '../../src/donnees/sqlite/schema';

/* ---------------------------------------------------------------------------
 * UC-13 — liste des missions du jour, triée par créneau PUIS par proximité
 * (fonctions pures du domaine — tri.ts). Hors ligne : la liste est relue
 * dans le miroir SQLite (chaque consultation en ligne sauvegarde les
 * missions reçues) — le collecteur garde son plan de tournée sans réseau.
 * Un bouton recalcule les distances depuis la position courante (permission
 * GPS demandée alors, avec explication en français).
 * ------------------------------------------------------------------------- */

interface LigneAffichee {
  demandeId: string;
  menageNom: string;
  quartierNom: string;
  creneauDebut: string;
  quantiteEstimee: number;
  distanceMetres?: number | null;
  statut: string;
  enArbitrage: boolean;
}

export default function EcranMissions() {
  const { t } = useTranslation();
  const router = useRouter();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const [missionsLocales, setMissionsLocales] = useState<LigneMission[]>([]);
  const [missionsProximite, setMissionsProximite] = useState<MissionDTO[] | null>(null);
  const [explication, setExplication] = useState(false);
  const [enCoursPosition, setEnCoursPosition] = useState(false);

  const missions = useQuery({
    queryKey: ['missions'],
    queryFn: () => conteneur?.api.missions(),
    enabled: Boolean(conteneur && session),
    refetchInterval: 60_000,
    retry: false,
  });

  // Miroir local : sauvegarde du dernier état connu (consultable hors ligne).
  useEffect(() => {
    if (missions.data && missions.data.length > 0) {
      void sauvegarderMissions(missions.data).catch(() => undefined);
      setMissionsProximite(null);
    }
  }, [missions.data]);

  // Repli hors ligne : lecture du miroir SQLite.
  useEffect(() => {
    if (missions.isError && conteneur) {
      conteneur.base
        .listerMissions()
        .then(setMissionsLocales)
        .catch(() => setMissionsLocales([]));
    }
  }, [missions.isError, conteneur]);

  const calculerProximite = async () => {
    setExplication(false);
    setEnCoursPosition(true);
    try {
      const permission = await Localisation.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(t('permissions.titre'), t('permissions.refus'));
        return;
      }
      const endroit = await Localisation.getCurrentPositionAsync({
        accuracy: Localisation.Accuracy.Balanced,
      });
      const recalculees = recalculerDistances(missions.data ?? [], {
        latitude: endroit.coords.latitude,
        longitude: endroit.coords.longitude,
      });
      setMissionsProximite(recalculees);
    } catch {
      Alert.alert(t('commun.erreur'), t('commun.erreurInconnue'));
    } finally {
      setEnCoursPosition(false);
    }
  };

  const horsLigne = missions.isError && estErreurReseau(missions.error);

  const lignes: LigneAffichee[] = horsLigne
    ? missionsLocales.map((ligne) => ({
        demandeId: ligne.demandeId,
        menageNom: ligne.menageNom,
        quartierNom: ligne.quartierNom,
        creneauDebut: ligne.creneauDebut,
        quantiteEstimee: ligne.quantiteEstimee,
        distanceMetres: ligne.distanceMetres,
        statut: ligne.statut,
        enArbitrage: ligne.enArbitrage,
      }))
    : trierMissionsParCreneauPuisProximite(missionsProximite ?? missions.data ?? []).map((mission) => ({
        demandeId: mission.demandeId,
        menageNom: mission.menageNom,
        quartierNom: mission.domicile.quartierNom,
        creneauDebut: mission.creneau.debut,
        quantiteEstimee: mission.quantiteEstimee,
        distanceMetres: mission.distanceMetres,
        statut: mission.statut,
        enArbitrage: false,
      }));

  return (
    <View style={styles.conteneur}>
      <DemandePermission
        visible={explication}
        explication={t('permissions.localisation.explication')}
        onContinuer={() => void calculerProximite()}
        onAnnuler={() => setExplication(false)}
      />

      <View style={styles.barre}>
        <Bouton titre={t('commun.actualiser')} compact variante="secondaire" onPress={() => missions.refetch()} />
        <Bouton
          titre={t('missions.proximite')}
          compact
          variante="secondaire"
          enCours={enCoursPosition}
          onPress={() => setExplication(true)}
        />
        <Bouton
          titre={t('disponibilite.titre')}
          compact
          variante="secondaire"
          onPress={() => router.push('/(collecteur)/disponibilite')}
        />
        <Bouton
          titre={t('performances.titre')}
          compact
          variante="secondaire"
          onPress={() => router.push('/(collecteur)/performances')}
        />
      </View>

      {horsLigne ? <Text style={styles.horsLigne}>{t('commun.horsLigne')}</Text> : null}

      <ScrollView contentContainerStyle={styles.contenu}>
        {lignes.length === 0 ? <Text style={styles.aucune}>{t('missions.aucune')}</Text> : null}
        {lignes.map((mission) => (
          <View key={mission.demandeId} style={styles.carte}>
            <Text style={styles.creneau}>
              {new Date(mission.creneauDebut).toLocaleTimeString('fr-FR', {
                hour: '2-digit',
                minute: '2-digit',
              })}
              {' — '}
              {mission.menageNom}
            </Text>
            <Text style={styles.detail}>
              {mission.quartierNom} — {t('mission.quantite', { nombre: mission.quantiteEstimee })}
              {mission.distanceMetres != null
                ? ` — ${t('commun.metres', { nombre: mission.distanceMetres })}`
                : ''}
            </Text>
            {mission.enArbitrage ? (
              <Text style={styles.arbitrage}>{t('synchronisation.conflitTransmis')}</Text>
            ) : null}
            <Bouton
              titre={t('missions.detail')}
              compact
              variante="secondaire"
              onPress={() => router.push(`/(collecteur)/mission/${mission.demandeId}`)}
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  conteneur: { flex: 1, backgroundColor: '#F5F7FA' },
  barre: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 12, paddingVertical: 8 },
  contenu: { padding: 12 },
  horsLigne: { color: '#B3261E', paddingHorizontal: 12, fontWeight: '600' },
  aucune: { color: '#607D8B', padding: 12 },
  carte: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    padding: 14,
    marginBottom: 10,
  },
  creneau: { fontWeight: '700', color: '#1F4E79', fontSize: 16 },
  detail: { color: '#607D8B', marginTop: 2, marginBottom: 8 },
  arbitrage: { color: '#8A5A00', marginTop: 4, fontWeight: '600' },
});
