import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as Localisation from 'expo-location';
import { Alert, Linking, ScrollView, StyleSheet, Text } from 'react-native';

import { Bouton } from '../../../src/composants/Bouton';
import { DemandePermission } from '../../../src/composants/DemandePermission';
import { Carte } from '../../../src/composants/Carte';
import { useConteneur } from '../../../src/hooks/useConteneur';
import { useMagasinSynchro } from '../../../src/etat/magasins';
import { estErreurReseau, formaterErreur } from '../../../src/domaine/erreurs';
import type { ItineraireDTO } from '../../../src/donnees/client-api';
import type { LigneMission } from '../../../src/donnees/sqlite/schema';

/* ---------------------------------------------------------------------------
 * UC-13 / UC-14 / UC-15 — détail d'une mission : domiciliaire sur la carte,
 * acceptation (« Démarrer la mission ») via POST /missions/:id/accepter,
 * itinéraire par GET /missions/:id/itineraire — le ROUTAGE est appelé
 * UNIQUEMENT ici, au démarrage, jamais à chaque rafraîchissement de
 * position (économie du quota Geoapify). La localisation en arrière-plan
 * (variante collecteur) est demandée au même moment : elle ne sert que
 * pendant une tournée active. Hors ligne, la mission est relue dans le
 * miroir SQLite.
 * ------------------------------------------------------------------------- */

export default function EcranMission() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conteneur = useConteneur();
  const enLigne = useMagasinSynchro((etat) => etat.enLigne);

  const [mission, setMission] = useState<LigneMission | null>(null);
  const [itineraire, setItineraire] = useState<ItineraireDTO | null>(null);
  const [demarree, setDemarree] = useState(false);
  const [explicationDemarrage, setExplicationDemarrage] = useState(false);
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    if (conteneur && id) {
      conteneur.base
        .lireMission(id)
        .then((ligne) => setMission(ligne ?? null))
        .catch(() => setMission(null));
    }
  }, [conteneur, id]);

  const demarrer = async () => {
    setExplicationDemarrage(false);
    if (!conteneur || !id) {
      return;
    }
    setEnCours(true);
    try {
      // Permission de tournée : position au premier plan, puis arrière-plan
      // (uniquement pendant une tournée active — justification au README).
      const permission = await Localisation.requestForegroundPermissionsAsync();
      if (permission.granted) {
        await Localisation.requestBackgroundPermissionsAsync().catch(() => undefined);
      }
      // 1. Acceptation de la mission (nécessite le réseau).
      await conteneur.api.accepterMission(id);
      await conteneur.base.marquerMission(id, 'AFFECTEE');
      setDemarree(true);
      // 2. Itinéraire — résolu par l'API, au démarrage uniquement.
      try {
        const reponse = await conteneur.api.itineraireMission(id);
        setItineraire(reponse.itineraire ?? null);
      } catch {
        setItineraire(null);
      }
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur)
          ? t('missions.horsLigneAcceptation')
          : formaterErreur(erreur, t('commun.erreurInconnue')),
      );
    } finally {
      setEnCours(false);
    }
  };

  const refuser = async () => {
    if (!conteneur || !id) {
      return;
    }
    setEnCours(true);
    try {
      await conteneur.api.refuserMission(id);
      router.replace('/(collecteur)/missions');
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur)
          ? t('missions.horsLigneAcceptation')
          : formaterErreur(erreur, t('commun.erreurInconnue')),
      );
    } finally {
      setEnCours(false);
    }
  };

  if (!mission) {
    return <Text style={styles.attente}>{t('commun.charger')}</Text>;
  }

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      <DemandePermission
        visible={explicationDemarrage}
        explication={t('permissions.localisationTournante.explication')}
        onContinuer={() => void demarrer()}
        onAnnuler={() => setExplicationDemarrage(false)}
      />

      <Text style={styles.menage}>{t('mission.menage', { nom: mission.menageNom })}</Text>
      <Text style={styles.detail}>
        {mission.quartierNom} — {t('mission.quantite', { nombre: mission.quantiteEstimee })}
      </Text>
      <Text style={styles.detail}>
        {t('mission.creneau')}: {new Date(mission.creneauDebut).toLocaleString('fr-FR')} —{' '}
        {new Date(mission.creneauFin).toLocaleTimeString('fr-FR')}
      </Text>
      {mission.enArbitrage ? (
        <Text style={styles.arbitrage}>{t('synchronisation.conflitTransmis')}</Text>
      ) : null}

      <Text style={styles.libelle}>{t('mission.repere')}</Text>
      <Text style={styles.repere}>{mission.repereAcces}</Text>

      <Carte
        marqueurs={[
          {
            id: 'domicile',
            latitude: mission.domicileLatitude,
            longitude: mission.domicileLongitude,
            libelle: t('mission.domicile'),
            principal: true,
          },
        ]}
        trace={itineraire?.points ?? undefined}
      />

      {itineraire ? (
        <>
          <Text style={styles.itineraire}>{t('mission.itineraire')}</Text>
          <Text style={styles.detail}>
            {t('mission.distanceItineraire', { valeur: t('commun.metres', { nombre: itineraire.distanceMetres }) })}
          </Text>
          <Text style={styles.detail}>
            {t('mission.dureeItineraire', {
              valeur: t('commun.minutes', { nombre: Math.round(itineraire.dureeSecondes / 60) }),
            })}
          </Text>
        </>
      ) : demarree ? (
        <Text style={styles.avertissement}>{t('mission.pasDItineraire')}</Text>
      ) : null}

      {!demarree ? (
        <>
          <Bouton
            titre={t('mission.demarrer')}
            variante="succes"
            enCours={enCours}
            onPress={() => setExplicationDemarrage(true)}
          />
          <Bouton titre={t('missions.refus')} variante="secondaire" enCours={enCours} onPress={() => void refuser()} />
        </>
      ) : (
        <Text style={styles.acceptee}>{t('mission.acceptee')}</Text>
      )}

      <Bouton
        titre={t('mission.enregistrerCollecte')}
        onPress={() => router.push({ pathname: '/(collecteur)/collecte', params: { id } })}
      />
      <Bouton
        titre={t('mission.signalerDifficulte')}
        variante="secondaire"
        onPress={() => router.push({ pathname: '/(collecteur)/difficulte', params: { id } })}
      />
      <Bouton
        titre={t('mission.appelMenage')}
        variante="texte"
        onPress={() => {
          if (mission.menageTelephone) {
            void Linking.openURL(`tel:${mission.menageTelephone}`);
          }
        }}
      />
      {enLigne === false ? (
        <Text style={styles.avertissement}>{t('synchronisation.horsLigneInfo')}</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  attente: { padding: 20, color: '#607D8B' },
  menage: { fontSize: 20, fontWeight: '700', color: '#1F4E79' },
  detail: { color: '#455A64', marginTop: 2 },
  arbitrage: { color: '#8A5A00', marginTop: 6, fontWeight: '600' },
  libelle: { fontSize: 15, fontWeight: '600', color: '#263238', marginTop: 12 },
  repere: { color: '#37474F' },
  itineraire: { fontWeight: '700', color: '#2E7D32', marginTop: 8 },
  avertissement: { color: '#B3261E', marginTop: 6 },
  acceptee: { color: '#2E7D32', fontWeight: '600', marginTop: 6 },
});
