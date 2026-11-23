import { useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import * as Localisation from 'expo-location';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';

import { Bouton } from '../../src/composants/Bouton';
import { ChampTexte } from '../../src/composants/Champ';
import { DemandePermission } from '../../src/composants/DemandePermission';
import { resolverZod } from '../../src/hooks/resolverZod';
import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession, useMagasinSynchro } from '../../src/etat/magasins';
import { rafraichirCompteurOutbox, synchroniserMaintenant } from '../../src/donnees/conteneur';
import { compresserPhoto } from '../../src/donnees/photos';
import { construireCleIdempotence } from '../../src/donnees/sqlite/outbox';
import { formaterErreur, estErreurReseau } from '../../src/domaine/erreurs';
import type { CollecteLocale } from '../../src/domaine/cas-utilisation';

/* ---------------------------------------------------------------------------
 * UC-14 — enregistrement d'une collecte sur le terrain, HORS LIGNE d'abord :
 *  1. quantité réellement collectée ;
 *  2. photo de preuve, COMPRESSÉE (largeur max 1280 px, qualité 0,6) avant
 *     mise en file ; elle est inscrite dans la table photos_en_attente pour
 *     son téléversement différé ;
 *  3. position GPS jointe au moment de la validation (permission demandée
 *     alors, avec explication) ;
 *  4. écriture dans la base locale ET dans l'outbox (type COLLECTE) avec
 *     l'HORODATAGE DE SAISIE (règle n° 13) et la clé d'idempotence
 *     (règle n° 12) — AVANT l'affichage optimiste ;
 *  5. le code de confirmation est affiché au collecteur pour le remettre
 *     au ménage (code provisoire jusqu'à la synchronisation).
 * ------------------------------------------------------------------------- */

const schemaFormulaire = z.object({
  quantiteReelle: z.coerce
    .number({ invalid_type_error: 'Saisissez un nombre.' })
    .int('Nombre entier attendu.')
    .min(1, 'Entre 1 et 200 sacs.')
    .max(200, 'Entre 1 et 200 sacs.'),
});

type Formulaire = z.infer<typeof schemaFormulaire>;

export default function EcranCollecte() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);
  const enLigne = useMagasinSynchro((etat) => etat.enLigne);

  const [permissionCamera, demanderCamera] = useCameraPermissions();
  const refAppareil = useRef<CameraView | null>(null);
  const [explicationCamera, setExplicationCamera] = useState(false);
  const [photoEnCours, setPhotoEnCours] = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [explicationPosition, setExplicationPosition] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [resultat, setResultat] = useState<CollecteLocale | null>(null);

  const formulaire = useForm<Formulaire>({
    resolver: resolverZod(schemaFormulaire),
    defaultValues: { quantiteReelle: 1 },
  });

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

  const validerPhoto = async (photo: { uri: string }) => {
    setPhotoEnCours(false);
    try {
      // Compression : largeur max 1280 px, qualité 0,6 (section 11).
      const uri = await compresserPhoto(photo.uri);
      setPhotoUri(uri);
      if (conteneur && id) {
        await conteneur.base.enregistrerPhotoEnAttente({
          id: construireCleIdempotence('pho', Date.now(), 1),
          cleIdempotence: construireCleIdempotence('col', Date.now(), 1),
          uriLocale: uri,
          largeur: 1280,
          hauteur: 0,
          tailleOctets: 0,
          horodatageCreation: Date.now(),
          televersee: false,
        });
      }
    } catch {
      Alert.alert(t('commun.erreur'), t('commun.erreurInconnue'));
    }
  };

  const photographier = async () => {
    try {
      const photo = await refAppareil.current?.takePictureAsync();
      if (photo) {
        await validerPhoto(photo);
      }
    } catch {
      Alert.alert(t('commun.erreur'), t('commun.erreurInconnue'));
    }
  };

  const soumettre = formulaire.handleSubmit(async (valeurs) => {
    if (!conteneur || !session || !id) {
      return;
    }
    setExplicationPosition(false);
    setEnCours(true);
    try {
      // La position est demandée au moment de la validation (là où elle sert).
      const permission = await Localisation.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(t('permissions.titre'), t('permissions.refus'));
        return;
      }
      const endroit = await Localisation.getCurrentPositionAsync({
        accuracy: Localisation.Accuracy.Balanced,
      });
      const position = {
        latitude: endroit.coords.latitude,
        longitude: endroit.coords.longitude,
        precision: endroit.coords.accuracy ?? 999,
      };

      // Écriture locale + outbox — horodatage de SAISIE pris dans le cas d'usage.
      const collecte = await conteneur.cas.enregistrerCollecte.executer({
        demandeId: id,
        collecteurId: session.utilisateurId,
        quantiteReelle: valeurs.quantiteReelle,
        position,
        photoRef: photoUri ?? undefined,
      });
      await rafraichirCompteurOutbox();
      setResultat(collecte);

      // Meilleur effort : si le réseau est présent, la file part immédiatement.
      if (enLigne !== false) {
        await synchroniserMaintenant().catch(() => undefined);
      }
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur) ? t('commun.erreurReseau') : formaterErreur(erreur, t('commun.erreurInconnue')),
      );
    } finally {
      setEnCours(false);
    }
  });

  if (resultat) {
    return (
      <View style={styles.conteneur}>
        <Text style={styles.titre}>{t('collecte.codeTitre')}</Text>
        <Text style={styles.code}>{resultat.codeConfirmation}</Text>
        <Text style={styles.detail}>{t('collecte.codeProvisoire', { code: resultat.codeConfirmation })}</Text>
        <Text style={styles.attente}>{t('collecte.enAttenteEnvoi')}</Text>
        <Bouton titre={t('missions.titre')} onPress={() => router.replace('/(collecteur)/missions')} />
      </View>
    );
  }

  if (photoEnCours) {
    return (
      <View style={styles.conteneurAppareil}>
        <CameraView ref={refAppareil} style={styles.appareil} />
        <Bouton titre={t('collecte.prendrePhoto')} onPress={() => void photographier()} />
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
      <DemandePermission
        visible={explicationPosition}
        explication={t('permissions.localisation.explication')}
        onContinuer={() => void soumettre()}
        onAnnuler={() => setExplicationPosition(false)}
      />

      <ChampTexte
        libelle={t('collecte.quantiteReelle')}
        sorte="nombre"
        erreur={formulaire.formState.errors.quantiteReelle?.message}
        onChangeText={(valeur) => formulaire.setValue('quantiteReelle', Number(valeur))}
        value={String(formulaire.watch('quantiteReelle'))}
      />

      <Text style={styles.libelle}>{t('collecte.photo')}</Text>
      {photoUri ? (
        <Text style={styles.detailPhoto}>{t('collecte.photoPrise')}</Text>
      ) : (
        <Bouton titre={t('collecte.prendrePhoto')} variante="secondaire" onPress={() => setExplicationCamera(true)} />
      )}
      <Text style={styles.aide}>{t('collecte.positionAuto')}</Text>

      <Bouton titre={t('collecte.valider')} variante="succes" enCours={enCours} onPress={() => setExplicationPosition(true)} />
      <Bouton titre={t('commun.retour')} variante="texte" onPress={() => router.back()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  conteneur: { flex: 1, padding: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F7FA' },
  conteneurAppareil: { flex: 1, backgroundColor: '#000000' },
  appareil: { flex: 1 },
  titre: { fontSize: 18, fontWeight: '700', color: '#1F4E79' },
  code: { fontSize: 44, fontWeight: '700', color: '#2E7D32', letterSpacing: 8, marginVertical: 12 },
  detail: { color: '#455A64', textAlign: 'center' },
  attente: { color: '#8A5A00', marginVertical: 12, fontWeight: '600', textAlign: 'center' },
  libelle: { fontSize: 15, fontWeight: '600', color: '#263238', marginTop: 12 },
  detailPhoto: { color: '#2E7D32', fontWeight: '600' },
  aide: { color: '#607D8B', marginTop: 6 },
});
