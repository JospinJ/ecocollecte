import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import * as Localisation from 'expo-location';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';

import { Bouton } from '../../src/composants/Bouton';
import { ChampTexte } from '../../src/composants/Champ';
import { Carte } from '../../src/composants/Carte';
import { DemandePermission } from '../../src/composants/DemandePermission';
import { resolverZod } from '../../src/hooks/resolverZod';
import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession } from '../../src/etat/magasins';
import { construireCleIdempotence } from '../../src/donnees/sqlite/outbox';
import { estErreurReseau, formaterErreur } from '../../src/domaine/erreurs';
import { PRECISION_MAX_METRES } from '@ecocollecte/noyau';

/* ---------------------------------------------------------------------------
 * UC-01 (localisation du domicile) — capture de la position GPS (la
 * permission est demandée ici, au moment où elle sert, avec explication),
 * carte de contrôle, repère d'accès, géocodage inverse mis en cache en base
 * locale, puis POST /menages/moi/domiciles (clé d'idempotence).
 * Une précision supérieure à 100 m exige une confirmation explicite
 * (objets-valeur Position du noyau — champ confirmePrecisionFaible).
 * ------------------------------------------------------------------------- */

const schemaFormulaire = z.object({
  repereAcces: z
    .string()
    .min(3, 'Le repère doit contenir au moins 3 caractères.')
    .max(200, 'Le repère est trop long (200 caractères maximum).'),
});

type Formulaire = z.infer<typeof schemaFormulaire>;

interface PositionCapturee {
  latitude: number;
  longitude: number;
  precision: number;
  libelle?: string | null;
}

export default function EcranDomiciles() {
  const { t } = useTranslation();
  const clientRequete = useQueryClient();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const domiciles = useQuery({
    queryKey: ['domiciles'],
    queryFn: () => conteneur?.api.domiciles(),
    enabled: Boolean(conteneur && session),
  });

  const [explication, setExplication] = useState(false);
  const [enCoursCapture, setEnCoursCapture] = useState(false);
  const [position, setPosition] = useState<PositionCapturee | null>(null);
  const [confirmePrecisionFaible, setConfirmePrecisionFaible] = useState(false);
  const [enCours, setEnCours] = useState(false);

  const formulaire = useForm<Formulaire>({
    resolver: resolverZod(schemaFormulaire),
    defaultValues: { repereAcces: '' },
  });

  const capturer = async () => {
    setExplication(false);
    if (!conteneur) {
      return;
    }
    setEnCoursCapture(true);
    try {
      const permission = await Localisation.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(t('permissions.titre'), t('permissions.refus'));
        return;
      }
      const endroit = await Localisation.getCurrentPositionAsync({
        accuracy: Localisation.Accuracy.Balanced,
      });
      const capturee: PositionCapturee = {
        latitude: endroit.coords.latitude,
        longitude: endroit.coords.longitude,
        precision: endroit.coords.accuracy ?? 999,
      };
      setPosition(capturee);
      setConfirmePrecisionFaible(false);
      // Géocodage inverse Geoapify — mis en cache en base locale par le
      // ServiceCartographieMobile (économie du quota gratuit).
      const libelle = await conteneur.carte.geocoderInverse({
        latitude: capturee.latitude,
        longitude: capturee.longitude,
      });
      setPosition({ ...capturee, libelle });
    } catch {
      Alert.alert(t('commun.erreur'), t('commun.erreurInconnue'));
    } finally {
      setEnCoursCapture(false);
    }
  };

  const soumettre = formulaire.handleSubmit(async (valeurs) => {
    if (!conteneur) {
      return;
    }
    if (!position) {
      Alert.alert(t('commun.erreur'), t('domiciles.capturer'));
      return;
    }
    if (position.precision > PRECISION_MAX_METRES && !confirmePrecisionFaible) {
      Alert.alert(t('commun.erreur'), t('domiciles.precisionFaible'));
      return;
    }
    setEnCours(true);
    try {
      await conteneur.api.creerDomicile(
        {
          position: {
            latitude: position.latitude,
            longitude: position.longitude,
            precision: position.precision,
          },
          repereAcces: valeurs.repereAcces,
          confirmePrecisionFaible: position.precision > PRECISION_MAX_METRES || undefined,
        },
        construireCleIdempotence('dom', Date.now(), 1),
      );
      await clientRequete.invalidateQueries({ queryKey: ['domiciles'] });
      await clientRequete.invalidateQueries({ queryKey: ['profil'] });
      Alert.alert(t('domiciles.enregistre'));
      setPosition(null);
      formulaire.reset({ repereAcces: '' });
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur)
          ? t('commun.erreurReseau')
          : formaterErreur(erreur, t('commun.erreurInconnue')),
      );
    } finally {
      setEnCours(false);
    }
  });

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      <DemandePermission
        visible={explication}
        explication={t('permissions.localisation.explication')}
        onContinuer={() => void capturer()}
        onAnnuler={() => setExplication(false)}
      />

      <Text style={styles.sousTitre}>{t('domiciles.sousTitre')}</Text>

      {(domiciles.data ?? []).map((domicile) => (
        <View key={domicile.id} style={styles.carte}>
          <Text style={styles.repere}>{domicile.repereAcces}</Text>
          <Text style={styles.detail}>{t('domiciles.quartier', { nom: domicile.quartierNom })}</Text>
          {domicile.pointRemise ? (
            <Text style={styles.detail}>
              {t('domiciles.libelle', { libelle: domicile.pointRemise.libelle })}
            </Text>
          ) : null}
        </View>
      ))}
      {(domiciles.data ?? []).length === 0 ? (
        <Text style={styles.aucune}>{t('domiciles.aucune')}</Text>
      ) : null}

      <Bouton
        titre={t('domiciles.capturer')}
        variante="secondaire"
        enCours={enCoursCapture}
        onPress={() => setExplication(true)}
      />

      {position ? (
        <>
          <Text style={styles.position}>
            {t('domiciles.positionCapturee', {
              coordonnees: `${position.latitude.toFixed(5)}, ${position.longitude.toFixed(5)}`,
            })}
          </Text>
          <Text style={styles.detail}>{t('domiciles.precision', { metres: Math.round(position.precision) })}</Text>
          {position.libelle ? (
            <Text style={styles.detail}>{t('domiciles.libelle', { libelle: position.libelle })}</Text>
          ) : null}
          {position.precision > PRECISION_MAX_METRES ? (
            <>
              <Text style={styles.avertissement}>{t('domiciles.precisionFaible')}</Text>
              <Bouton
                titre={t('domiciles.confirmerQuandMeme')}
                variante={confirmePrecisionFaible ? 'succes' : 'secondaire'}
                compact
                onPress={() => setConfirmePrecisionFaible((precedent) => !precedent)}
              />
            </>
          ) : null}
          <Carte
            marqueurs={[
              {
                id: 'position-capturee',
                latitude: position.latitude,
                longitude: position.longitude,
                libelle: t('domiciles.titre'),
                principal: true,
              },
            ]}
            hauteur={200}
          />
        </>
      ) : null}

      <ChampTexte
        libelle={t('domiciles.repere')}
        placeholder="Ex. portail bleu, face à la pharmacie"
        erreur={formulaire.formState.errors.repereAcces?.message}
        onChangeText={(valeur) => formulaire.setValue('repereAcces', valeur)}
        value={formulaire.watch('repereAcces')}
      />

      <Bouton titre={t('commun.enregistrer')} onPress={() => void soumettre()} enCours={enCours} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  sousTitre: { color: '#455A64', marginBottom: 12 },
  carte: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    padding: 14,
    marginBottom: 10,
  },
  repere: { fontWeight: '600', color: '#1F4E79' },
  detail: { color: '#607D8B', marginTop: 2 },
  aucune: { color: '#607D8B', marginBottom: 10 },
  position: { color: '#263238', fontWeight: '600', marginTop: 10 },
  avertissement: { color: '#B3261E', marginTop: 6 },
});
