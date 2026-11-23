import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Bouton } from '../../../src/composants/Bouton';
import { ChampTexte } from '../../../src/composants/Champ';
import { Carte } from '../../../src/composants/Carte';
import { useConteneur } from '../../../src/hooks/useConteneur';
import { useMagasinSession } from '../../../src/etat/magasins';
import { estErreurReseau, formaterErreur } from '../../../src/domaine/erreurs';
import type { DemandeDTO } from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * UC-07 / UC-08 — suivi d'une demande : carte du domicile, statut (actualisé
 * par interrogation périodique de GET /demandes/:id), délai estimé du créneau,
 * confirmation par code à 6 chiffres, évaluation, annulation.
 *
 * Une demande créée HORS LIGNE (identifiant local « dem_att_… ») est relue
 * en base locale : l'écran affiche l'état optimiste et le bandeau indique
 * l'envoi en attente.
 * ------------------------------------------------------------------------- */

/** Préfixe des identifiants de demandes créées localement (hors ligne). */
export const PREFIXE_DEMANDE_LOCALE = 'dem_att';

interface VueDemande {
  id: string;
  statut: string;
  creneauDebut: string;
  creneauFin: string;
  quantiteEstimee: number;
  montant: number;
  domicileId: string;
  collecteurNom?: string;
  localeNonSynchronisee: boolean;
}

export function estDemandeLocale(id: string): boolean {
  return id.startsWith(PREFIXE_DEMANDE_LOCALE);
}

export default function EcranSuivi() {
  const { t } = useTranslation();
  const router = useRouter();
  const clientRequete = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const [code, setCode] = useState('');
  const [motifAnnulation, setMotifAnnulation] = useState('');
  const [enCours, setEnCours] = useState(false);

  const suivi = useQuery({
    queryKey: ['demande', id],
    queryFn: async (): Promise<VueDemande> => {
      if (!conteneur) {
        throw new Error(t('commun.charger'));
      }
      if (estDemandeLocale(id)) {
        const locale = await conteneur.base.lireDemande(id);
        if (!locale) {
          throw new Error(t('commun.aucuneDonnee'));
        }
        return {
          id: locale.id,
          statut: locale.statut,
          creneauDebut: locale.creneauDebut,
          creneauFin: locale.creneauFin,
          quantiteEstimee: locale.quantiteEstimee,
          montant: locale.montant,
          domicileId: locale.domicileId,
          localeNonSynchronisee: locale.localeNonSynchronisee,
        };
      }
      const demande: DemandeDTO = await conteneur.api.consulterDemande(id);
      return {
        id: demande.id,
        statut: demande.statut,
        creneauDebut: demande.creneau.debut,
        creneauFin: demande.creneau.fin,
        quantiteEstimee: demande.quantiteEstimee,
        montant: demande.montant,
        domicileId: demande.domicileId,
        collecteurNom: demande.collecteurNom,
        localeNonSynchronisee: false,
      };
    },
    enabled: Boolean(conteneur && id),
    refetchInterval: (requete) =>
      requete.state.data && requete.state.data.statut !== 'CONFIRMEE' ? 15_000 : false,
  });

  const domiciles = useQuery({
    queryKey: ['domiciles'],
    queryFn: () => conteneur?.api.domiciles(),
    enabled: Boolean(conteneur && session && !estDemandeLocale(id ?? '')),
  });

  useEffect(() => {
    if (suivi.isError) {
      Alert.alert(t('commun.erreur'), formaterErreur(suivi.error, t('commun.erreurInconnue')));
    }
  }, [suivi.isError, suivi.error, t]);

  const vue = suivi.data;
  const domicile = domiciles.data?.find((d) => d.id === vue?.domicileId);

  const confirmer = async () => {
    if (!conteneur || !vue) {
      return;
    }
    setEnCours(true);
    try {
      await conteneur.api.confirmerDemande(vue.id, code);
      await clientRequete.invalidateQueries({ queryKey: ['demande', id] });
      Alert.alert(t('suivi.confirme'));
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur)
          ? t('commun.erreurReseau')
          : formaterErreur(erreur, t('suivi.codeInvalide')),
      );
    } finally {
      setEnCours(false);
    }
  };

  const annuler = async () => {
    if (!conteneur || !vue) {
      return;
    }
    setEnCours(true);
    try {
      await conteneur.api.annulerDemande(vue.id, motifAnnulation || "Annulation depuis l'application");
      await clientRequete.invalidateQueries({ queryKey: ['demande', id] });
      Alert.alert(t('suivi.annulee'));
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur) ? t('commun.erreurReseau') : formaterErreur(erreur, t('commun.erreurInconnue')),
      );
    } finally {
      setEnCours(false);
    }
  };

  if (!vue) {
    return (
      <View style={styles.attente}>
        <Text>{t('commun.charger')}</Text>
      </View>
    );
  }

  const annulable = vue.statut === 'EN_ATTENTE' || vue.statut === 'AFFECTEE';

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      {vue.localeNonSynchronisee ? (
        <Text style={styles.encartHorsLigne}>{t('suivi.horsLigneDetail')}</Text>
      ) : null}

      <Text style={styles.statut}>{t(`statutsDemande.${vue.statut}`)}</Text>
      <Text style={styles.detail}>
        {t('mission.creneau')}: {new Date(vue.creneauDebut).toLocaleString('fr-FR')} —{' '}
        {new Date(vue.creneauFin).toLocaleTimeString('fr-FR')}
      </Text>
      <Text style={styles.detail}>
        {t('mission.quantite', { nombre: vue.quantiteEstimee })}
      </Text>
      {vue.montant > 0 ? (
        <Text style={styles.detail}>{t('commun.fcfa', { montant: vue.montant })}</Text>
      ) : null}

      {vue.collecteurNom ? (
        <Text style={styles.collecteur}>{t('suivi.collecteurNomme', { nom: vue.collecteurNom })}</Text>
      ) : vue.statut === 'EN_ATTENTE' ? (
        <Text style={styles.nonAffectee}>{t('suivi.nonAffectee')}</Text>
      ) : null}

      <Carte
        marqueurs={
          domicile
            ? [
                {
                  id: 'domicile',
                  latitude: domicile.position.latitude,
                  longitude: domicile.position.longitude,
                  libelle: t('domiciles.titre'),
                  principal: true,
                },
              ]
            : []
        }
      />

      {vue.statut === 'REALISEE' && !vue.localeNonSynchronisee ? (
        <>
          <ChampTexte
            libelle={t('suivi.code')}
            sorte="code"
            value={code}
            onChangeText={setCode}
            placeholder="123456"
          />
          <Bouton titre={t('suivi.confirmer')} onPress={() => void confirmer()} enCours={enCours} />
        </>
      ) : null}

      {vue.statut === 'CONFIRMEE' ? (
        <Bouton
          titre={t('suivi.evaluer')}
          variante="succes"
          onPress={() => router.push({ pathname: '/(menage)/evaluation', params: { id: vue.id } })}
        />
      ) : null}

      {annulable && !vue.localeNonSynchronisee ? (
        <>
          <ChampTexte
            libelle={t('suivi.motifAnnulation')}
            value={motifAnnulation}
            onChangeText={setMotifAnnulation}
          />
          <Bouton titre={t('suivi.annuler')} variante="danger" onPress={() => void annuler()} enCours={enCours} />
        </>
      ) : null}

      {vue.localeNonSynchronisee ? (
        <Text style={styles.encartHorsLigne}>{t('synchronisation.horsLigneInfo')}</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  attente: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  encartHorsLigne: {
    backgroundColor: '#FFF8E1',
    borderColor: '#F9A825',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    color: '#8A5A00',
    marginBottom: 10,
  },
  statut: { fontSize: 20, fontWeight: '700', color: '#1F4E79' },
  detail: { color: '#455A64', marginTop: 4 },
  collecteur: { color: '#2E7D32', fontWeight: '600', marginTop: 8 },
  nonAffectee: { color: '#8A5A00', marginTop: 8 },
});
