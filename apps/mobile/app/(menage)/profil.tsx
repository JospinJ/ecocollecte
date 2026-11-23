import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import * as Notifications from 'expo-notifications';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput } from 'react-native';

import { Bouton } from '../../src/composants/Bouton';
import { DemandePermission } from '../../src/composants/DemandePermission';
import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession, lireVariante } from '../../src/etat/magasins';
import { fermerSession } from '../../src/donnees/conteneur';
import { estErreurReseau, formaterErreur } from '../../src/domaine/erreurs';
import type { ProfilMenageDTO } from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * UC-03 — profil du ménage : lecture (GET /menages/moi), mise à jour du nom
 * et de la préférence de notification (PATCH /menages/moi), déconnexion.
 * La permission de notification est demandée AU MOMENT où l'usager choisit
 * « Notifications sur le téléphone » — jamais avant (section 16.4).
 * ------------------------------------------------------------------------- */

const PREFERENCES: Array<{ valeur: 'PUSH' | 'SMS' | 'AUCUNE'; libelle: string }> = [
  { valeur: 'PUSH', libelle: 'PUSH' },
  { valeur: 'SMS', libelle: 'SMS' },
  { valeur: 'AUCUNE', libelle: 'AUCUNE' },
];

export default function EcranProfil() {
  const { t } = useTranslation();
  const router = useRouter();
  const clientRequete = useQueryClient();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const profil = useQuery({
    queryKey: ['profil'],
    queryFn: () => conteneur?.api.profilMenage(),
    enabled: Boolean(conteneur && session),
  });

  const [nom, setNom] = useState('');
  const [prefNotification, setPrefNotification] = useState<'PUSH' | 'SMS' | 'AUCUNE'>('SMS');
  const [enCours, setEnCours] = useState(false);
  const [explicationNotifications, setExplicationNotifications] = useState(false);

  useEffect(() => {
    if (profil.data) {
      setNom(profil.data.nom);
      setPrefNotification(profil.data.prefNotification);
    }
  }, [profil.data]);

  const choisirPreference = (valeur: 'PUSH' | 'SMS' | 'AUCUNE') => {
    if (valeur === 'PUSH') {
      // Explication d'abord, demande système ensuite (permission au bon moment).
      setExplicationNotifications(true);
      return;
    }
    setPrefNotification(valeur);
  };

  const demanderNotifications = async () => {
    setExplicationNotifications(false);
    setPrefNotification('PUSH');
    try {
      const permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(t('permissions.titre'), t('permissions.refus'));
      }
    } catch {
      // Meilleur effort : la préférence reste enregistrée côté serveur.
    }
  };

  const enregistrer = async () => {
    if (!conteneur) {
      return;
    }
    setEnCours(true);
    try {
      await conteneur.api.modifierProfil({
        nom: nom.trim() || undefined,
        prefNotification,
      });
      await clientRequete.invalidateQueries({ queryKey: ['profil'] });
      Alert.alert(t('profil.enregistre'));
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur) ? t('commun.erreurReseau') : formaterErreur(erreur, t('commun.erreurInconnue')),
      );
    } finally {
      setEnCours(false);
    }
  };

  const deconnecter = async () => {
    await fermerSession();
    Alert.alert(t('profil.titre'), t('profil.deconnecte'));
    router.replace(lireVariante() === 'unique' ? '/' : '/(menage)/inscription');
  };

  const donnees: ProfilMenageDTO | undefined = profil.data;

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      <DemandePermission
        visible={explicationNotifications}
        explication={t('permissions.notifications.explication')}
        onContinuer={() => void demanderNotifications()}
        onAnnuler={() => {
          setExplicationNotifications(false);
          setPrefNotification('SMS');
        }}
      />

      <Text style={styles.section}>{t('profil.mesInformations')}</Text>
      <Text style={styles.information}>
        {t('commun.telephone')} : {donnees?.telephone ?? session?.telephone ?? ''}
      </Text>
      <Text style={styles.information}>
        {t('commun.nom')} : {donnees?.nom ?? session?.nom ?? ''}
      </Text>

      <Text style={styles.libelle}>{t('commun.nom')}</Text>
      <TextInput style={styles.saisie} value={nom} onChangeText={setNom} placeholderTextColor="#8A8A8A" />

      <Text style={styles.section}>{t('profil.preferences')}</Text>
      {PREFERENCES.map((candidat) => (
        <Pressable
          key={candidat.valeur}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: prefNotification === candidat.valeur }}
          style={[styles.choix, prefNotification === candidat.valeur ? styles.choixActif : null]}
          onPress={() => choisirPreference(candidat.valeur)}
        >
          <Text style={styles.libelleChoix}>{t(`profil.notifications.${candidat.valeur}`)}</Text>
        </Pressable>
      ))}

      <Bouton titre={t('profil.enregistrer')} onPress={() => void enregistrer()} enCours={enCours} />
      <Bouton titre={t('commun.deconnexion')} variante="danger" onPress={() => void deconnecter()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  section: { fontSize: 16, fontWeight: '600', color: '#37474F', marginTop: 14, marginBottom: 6 },
  information: { color: '#455A64', marginBottom: 4 },
  libelle: { fontSize: 15, fontWeight: '600', color: '#263238', marginBottom: 6 },
  saisie: {
    borderWidth: 1,
    borderColor: '#B0BEC5',
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    minHeight: 50,
    fontSize: 16,
    color: '#263238',
  },
  choix: {
    borderWidth: 1,
    borderColor: '#B0BEC5',
    borderRadius: 8,
    padding: 12,
    marginVertical: 4,
    backgroundColor: '#FFFFFF',
  },
  choixActif: { borderColor: '#1F4E79', backgroundColor: '#E8F0F8' },
  libelleChoix: { color: '#37474F' },
});
