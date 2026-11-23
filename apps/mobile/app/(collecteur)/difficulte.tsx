import { useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useTranslation } from 'react-i18next';
import * as Localisation from 'expo-location';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Bouton } from '../../src/composants/Bouton';
import { DemandePermission } from '../../src/composants/DemandePermission';
import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession } from '../../src/etat/magasins';
import { rafraichirCompteurOutbox } from '../../src/donnees/conteneur';
import { compresserPhoto } from '../../src/donnees/photos';
import { formaterErreur } from '../../src/domaine/erreurs';
import type { MotifDifficulte } from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * UC-15 — signalement d'une difficulté (usager absent, domicile
 * inaccessible, déchets non conformes, panne, autre) : motif, commentaire,
 * photo facultative compressée, position GPS. Écriture locale + outbox
 * (type DIFFICULTE) — l'horodatage retenu est celui de la SAISIE.
 * Trois signalements « domicile inaccessible » sur un même domicile
 * déclenchent côté serveur la proposition d'un point de remise (règle 15).
 * ------------------------------------------------------------------------- */

const MOTIFS: Array<{ valeur: MotifDifficulte; libelle: string }> = [
  { valeur: 'USAGER_ABSENT', libelle: 'USAGER_ABSENT' },
  { valeur: 'DOMICILE_INACCESSIBLE', libelle: 'DOMICILE_INACCESSIBLE' },
  { valeur: 'DECHETS_NON_CONFORMES', libelle: 'DECHETS_NON_CONFORMES' },
  { valeur: 'PANNE', libelle: 'PANNE' },
  { valeur: 'AUTRE', libelle: 'AUTRE' },
];

export default function EcranDifficulte() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const [motif, setMotif] = useState<MotifDifficulte | null>(null);
  const [commentaire, setCommentaire] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const [permissionCamera, demanderCamera] = useCameraPermissions();
  const refAppareil = useRef<CameraView | null>(null);
  const [explicationCamera, setExplicationCamera] = useState(false);
  const [photoEnCours, setPhotoEnCours] = useState(false);

  const prendrePhoto = async () => {
    setExplicationCamera(false);
    if (!permissionCamera?.granted) {
      const permission = await demanderCamera();
      if (!permission.granted) {
        Alert.alert(t('permissions.titre'), t('permissions.refus'));
        return;
      }
    }
    setPhotoEnCours(true);
  };

  const photographier = async () => {
    try {
      const photo = await refAppareil.current?.takePictureAsync();
      if (!photo) {
        return;
      }
      setPhotoEnCours(false);
      setPhotoUri(await compresserPhoto(photo.uri));
    } catch {
      Alert.alert(t('commun.erreur'), t('commun.erreurInconnue'));
    }
  };

  const signaler = async () => {
    if (!conteneur || !session || !id) {
      return;
    }
    if (!motif) {
      setErreur(t('difficulte.motif'));
      return;
    }
    setErreur(null);
    setEnCours(true);
    try {
      // Position jointe au moment du signalement (meilleur effort).
      let position: { latitude: number; longitude: number; precision: number } | undefined;
      try {
        const permission = await Localisation.requestForegroundPermissionsAsync();
        if (permission.granted) {
          const endroit = await Localisation.getCurrentPositionAsync({
            accuracy: Localisation.Accuracy.Balanced,
          });
          position = {
            latitude: endroit.coords.latitude,
            longitude: endroit.coords.longitude,
            precision: endroit.coords.accuracy ?? 999,
          };
        }
      } catch {
        position = undefined;
      }

      await conteneur.cas.signalerDifficulte.executer({
        demandeId: id,
        motif,
        commentaire: commentaire.trim() || undefined,
        position,
        photoRef: photoUri ?? undefined,
      });
      await rafraichirCompteurOutbox();
      Alert.alert(t('difficulte.signalee'));
      router.replace('/(collecteur)/missions');
    } catch (err) {
      Alert.alert(t('commun.erreur'), formaterErreur(err, t('commun.erreurInconnue')));
    } finally {
      setEnCours(false);
    }
  };

  if (photoEnCours) {
    return (
      <View style={styles.conteneurAppareil}>
        <CameraView ref={refAppareil} style={styles.appareil} />
        <Bouton titre={t('difficulte.prendrePhoto')} onPress={() => void photographier()} />
        <Bouton titre={t('commun.annuler')} variante="texte" onPress={() => setPhotoEnCours(false)} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      <DemandePermission
        visible={explicationCamera}
        explication={t('permissions.camera.explication')}
        onContinuer={() => void prendrePhoto()}
        onAnnuler={() => setExplicationCamera(false)}
      />

      <Text style={styles.libelle}>{t('difficulte.motif')}</Text>
      <View style={styles.ligneMotifs}>
        {MOTIFS.map((candidat) => (
          <Bouton
            key={candidat.valeur}
            titre={t(`difficulte.motifs.${candidat.valeur}`)}
            compact
            variante={motif === candidat.valeur ? 'primaire' : 'secondaire'}
            onPress={() => setMotif(candidat.valeur)}
          />
        ))}
      </View>
      {erreur ? <Text style={styles.erreur}>{erreur}</Text> : null}

      <Text style={styles.libelle}>{t('difficulte.commentaire')}</Text>
      <TextInput
        style={styles.zone}
        multiline
        maxLength={500}
        value={commentaire}
        onChangeText={setCommentaire}
        placeholderTextColor="#8A8A8A"
      />

      <Text style={styles.libelle}>{t('difficulte.photo')}</Text>
      {photoUri ? (
        <Text style={styles.detailPhoto}>{t('collecte.photoPrise')}</Text>
      ) : (
        <Bouton titre={t('difficulte.prendrePhoto')} variante="secondaire" onPress={() => setExplicationCamera(true)} />
      )}

      <Bouton titre={t('difficulte.signaler')} variante="danger" enCours={enCours} onPress={() => void signaler()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  conteneurAppareil: { flex: 1, backgroundColor: '#000000' },
  appareil: { flex: 1 },
  libelle: { fontSize: 15, fontWeight: '600', color: '#263238', marginTop: 12, marginBottom: 6 },
  ligneMotifs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  zone: {
    borderWidth: 1,
    borderColor: '#B0BEC5',
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    padding: 12,
    minHeight: 100,
    textAlignVertical: 'top',
    fontSize: 15,
    color: '#263238',
  },
  erreur: { color: '#B3261E', marginTop: 4 },
  detailPhoto: { color: '#2E7D32', fontWeight: '600' },
});
