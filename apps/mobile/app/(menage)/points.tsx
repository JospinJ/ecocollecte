import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Bouton } from '../../src/composants/Bouton';
import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession } from '../../src/etat/magasins';
import { estErreurReseau, formaterErreur } from '../../src/domaine/erreurs';

/* ---------------------------------------------------------------------------
 * UC-10 / UC-11 — mes points et récompenses :
 *  - solde : GET /menages/moi (champ soldePoints — le point d'entrée
 *    /points/solde n'existe pas) ;
 *  - historique des opérations : GET /points/historique ;
 *  - catalogue : GET /recompenses, puis POST /recompenses/:code/utiliser.
 * Les points sont crédités à la CONFIRMATION d'une collecte (règle n° 9) :
 * l'historique explique chaque mouvement.
 * ------------------------------------------------------------------------- */

export default function EcranPoints() {
  const { t } = useTranslation();
  const clientRequete = useQueryClient();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const profil = useQuery({
    queryKey: ['profil'],
    queryFn: () => conteneur?.api.profilMenage(),
    enabled: Boolean(conteneur && session),
  });
  const historique = useQuery({
    queryKey: ['points-historique'],
    queryFn: () => conteneur?.api.historiquePoints(),
    enabled: Boolean(conteneur && session),
  });
  const recompenses = useQuery({
    queryKey: ['recompenses'],
    queryFn: () => conteneur?.api.recompenses(),
    enabled: Boolean(conteneur && session),
  });

  const [enCours, setEnCours] = useState<string | null>(null);

  const utiliser = async (code: string, coutPoints: number) => {
    if (!conteneur || !profil.data) {
      return;
    }
    if ((profil.data.soldePoints ?? 0) < coutPoints) {
      Alert.alert(t('commun.erreur'), t('points.insuffisant'));
      return;
    }
    setEnCours(code);
    try {
      await conteneur.api.utiliserRecompense(code);
      await Promise.all([
        clientRequete.invalidateQueries({ queryKey: ['profil'] }),
        clientRequete.invalidateQueries({ queryKey: ['points-historique'] }),
        clientRequete.invalidateQueries({ queryKey: ['recompenses'] }),
      ]);
      Alert.alert(t('points.utilisee', { libelle: code }));
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur) ? t('commun.erreurReseau') : formaterErreur(erreur, t('commun.erreurInconnue')),
      );
    } finally {
      setEnCours(null);
    }
  };

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      <Text style={styles.solde}>{t('points.solde')}</Text>
      <Text style={styles.valeurSolde}>{t('commun.points', { nombre: profil.data?.soldePoints ?? 0 })}</Text>

      <Text style={styles.section}>{t('points.historique')}</Text>
      {(historique.data ?? []).map((operation) => (
        <View key={operation.id} style={styles.ligneHistorique}>
          <Text style={operation.sens === 'CREDIT' ? styles.credit : styles.debit}>
            {t(`points.sens.${operation.sens}`)} : {operation.points}
          </Text>
          <Text style={styles.motif}>
            {operation.motif} — {new Date(operation.date).toLocaleDateString('fr-FR')}
          </Text>
        </View>
      ))}

      <Text style={styles.section}>{t('points.recompenses')}</Text>
      {(recompenses.data ?? []).map((recompense) => (
        <View key={recompense.code} style={styles.ligneHistorique}>
          <Text style={styles.libelleRecompense}>
            {recompense.libelle} — {t('commun.points', { nombre: recompense.coutPoints })}
          </Text>
          <Text style={styles.motif}>
            {t('points.stock', { nombre: recompense.stock })}
          </Text>
          <Bouton
            titre={t('points.utiliser')}
            compact
            variante="secondaire"
            enCours={enCours === recompense.code}
            desactive={recompense.stock <= 0}
            onPress={() => void utiliser(recompense.code, recompense.coutPoints)}
          />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  solde: { fontSize: 15, color: '#607D8B', fontWeight: '600' },
  valeurSolde: { fontSize: 32, fontWeight: '700', color: '#2E7D32', marginBottom: 12 },
  section: { fontSize: 16, fontWeight: '600', color: '#37474F', marginTop: 16, marginBottom: 8 },
  ligneHistorique: {
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    padding: 12,
    marginBottom: 8,
  },
  credit: { color: '#2E7D32', fontWeight: '600' },
  debit: { color: '#B3261E', fontWeight: '600' },
  motif: { color: '#607D8B', marginTop: 2 },
  libelleRecompense: { color: '#263238', fontWeight: '600' },
});
