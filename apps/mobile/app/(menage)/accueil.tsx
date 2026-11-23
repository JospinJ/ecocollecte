import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Bouton } from '../../src/composants/Bouton';
import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession } from '../../src/etat/magasins';
import type { DemandeDTO } from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * Accueil du ménage — le gros bouton « Appeler un collecteur » (UC-04)
 * domine l'écran : un appui envoie la demande, la position du domicile
 * choisie part avec elle. Autour : demandes en cours, solde de points,
 * accès au calendrier, à l'abonnement, à l'historique, au profil et au
 * domicile. Le solde vient de GET /menages/moi (champ soldePoints).
 * ------------------------------------------------------------------------- */

const STATUTS_ACTIFS: DemandeDTO['statut'][] = [
  'EN_ATTENTE',
  'AFFECTEE',
  'EN_COURS',
  'REALISEE',
];

export default function EcranAccueil() {
  const { t } = useTranslation();
  const router = useRouter();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const profil = useQuery({
    queryKey: ['profil'],
    queryFn: () => conteneur?.api.profilMenage(),
    enabled: Boolean(conteneur && session),
    refetchInterval: 60_000,
  });

  const demandes = useQuery({
    queryKey: ['demandes'],
    queryFn: () => conteneur?.api.listerDemandes(),
    enabled: Boolean(conteneur && session),
    refetchInterval: 30_000,
  });

  const actives =
    demandes.data?.elements?.filter((demande) => STATUTS_ACTIFS.includes(demande.statut)) ?? [];
  const domiciles = profil.data?.domiciles ?? [];

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      <Text style={styles.salutation}>{t('accueil.salutation', { nom: session?.nom ?? '' })}</Text>
      {profil.data ? (
        <Text style={styles.solde}>{t('accueil.soldePoints', { nombre: profil.data.soldePoints })}</Text>
      ) : null}

      <Bouton
        titre={t('accueil.appelerCollecteur')}
        variante="succes"
        onPress={() => router.push('/(menage)/demande')}
      />
      <Text style={styles.detail}>{t('accueil.appelerDetail')}</Text>

      <Text style={styles.section}>{t('accueil.demandesEnCours', { nombre: actives.length })}</Text>
      {domiciles.length === 0 ? (
        <Text style={styles.avertissement}>{t('demande.domicileManquant')}</Text>
      ) : null}
      {actives.length === 0 ? (
        <Text style={styles.aucune}>{t('accueil.aucuneDemande')}</Text>
      ) : (
        actives.slice(0, 3).map((demande) => (
          <Bouton
            key={demande.id}
            titre={`${t(`statutsDemande.${demande.statut}`)} — ${t('commun.quantite')} ${demande.quantiteEstimee}`}
            variante="secondaire"
            compact
            onPress={() => router.push(`/(menage)/suivi/${demande.id}`)}
          />
        ))
      )}

      <View style={styles.grille}>
        <Bouton titre={t('accueil.domiciles')} compact variante="secondaire" onPress={() => router.push('/(menage)/domiciles')} />
        <Bouton titre={t('accueil.calendrier')} compact variante="secondaire" onPress={() => router.push('/(menage)/calendrier')} />
        <Bouton titre={t('accueil.abonnement')} compact variante="secondaire" onPress={() => router.push('/(menage)/abonnement')} />
        <Bouton titre={t('accueil.points')} compact variante="secondaire" onPress={() => router.push('/(menage)/points')} />
        <Bouton titre={t('accueil.historique')} compact variante="secondaire" onPress={() => router.push('/(menage)/historique')} />
        <Bouton titre={t('accueil.profil')} compact variante="secondaire" onPress={() => router.push('/(menage)/profil')} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  salutation: { fontSize: 22, fontWeight: '700', color: '#1F4E79' },
  solde: { fontSize: 15, color: '#2E7D32', fontWeight: '600', marginTop: 4, marginBottom: 14 },
  detail: { color: '#607D8B', textAlign: 'center', marginVertical: 8 },
  section: { marginTop: 18, marginBottom: 6, fontSize: 16, fontWeight: '600', color: '#37474F' },
  aucune: { color: '#607D8B', marginBottom: 8 },
  avertissement: { color: '#B3261E', marginBottom: 8 },
  grille: { marginTop: 10, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
