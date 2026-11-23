import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Bouton } from './Bouton';
import { useMagasinSynchro } from '../etat/magasins';
import { synchroniserMaintenant } from '../donnees/conteneur';
import type { BilanSynchronisation } from '../donnees/synchronisation';

/* ---------------------------------------------------------------------------
 * Bandeau d'état de synchronisation — présent sur les écrans du collecteur.
 * Affiche :
 *  - le nombre d'opérations en attente d'envoi (file d'envoi « outbox ») ;
 *  - le bouton « Envoyer maintenant » (déclenche le rejeu immédiat) ;
 *  - l'état hors ligne ;
 *  - les messages d'arbitrage renvoyés par le serveur (conflits à arbitrer).
 * ------------------------------------------------------------------------- */

export function BandeauSync() {
  const { t } = useTranslation();
  const { nombreOperationsEnAttente, envoiEnCours, enLigne, messagesArbitrage } = useMagasinSynchro();

  const envoyer = async () => {
    let bilan: BilanSynchronisation | null = null;
    try {
      bilan = await synchroniserMaintenant();
    } catch {
      Alert.alert(t('commun.erreur'), t('synchronisation.echec'));
      return;
    }
    if (!bilan) {
      return;
    }
    if (bilan.echecReseau) {
      Alert.alert(t('commun.erreur'), t('synchronisation.echec'));
    }
    if (bilan.enArbitrage > 0) {
      Alert.alert(t('synchronisation.conflitTransmis'));
    }
  };

  if (nombreOperationsEnAttente === 0 && enLigne !== false && messagesArbitrage.length === 0) {
    return null;
  }

  return (
    <View style={styles.bandeau}>
      <View style={styles.ligne}>
        <View style={styles.ligneEtat}>
          {enLigne === false ? <View style={styles.pointHorsLigne} /> : null}
          <Text style={styles.texte}>
            {enLigne === false
              ? t('commun.horsLigne')
              : nombreOperationsEnAttente > 0
                ? t('synchronisation.operationsEnAttente', { nombre: nombreOperationsEnAttente })
                : t('synchronisation.aucuneEnAttente')}
          </Text>
        </View>
        {nombreOperationsEnAttente > 0 ? (
          <Bouton
            titre={
              envoiEnCours ? t('synchronisation.envoiEnCours') : t('synchronisation.envoyerMaintenant')
            }
            compact
            variante="succes"
            enCours={envoiEnCours}
            onPress={() => {
              void envoyer();
            }}
          />
        ) : null}
      </View>
      {enLigne === false ? (
        <Text style={styles.detail}>{t('synchronisation.horsLigneInfo')}</Text>
      ) : null}
      {messagesArbitrage.length > 0 ? (
        <ScrollView horizontal style={styles.ligneArbitrage}>
          {messagesArbitrage.slice(0, 3).map((message, indice) => (
            <Text key={`${indice}-${message}`} style={styles.arbitrage}>
              {t('synchronisation.enArbitrage', { message })}
            </Text>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bandeau: {
    backgroundColor: '#E8F0F8',
    borderBottomWidth: 1,
    borderBottomColor: '#B0C4D8',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  ligne: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ligneEtat: { flexDirection: 'row', alignItems: 'center', flex: 1, flexWrap: 'wrap' },
  pointHorsLigne: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#B3261E',
    marginRight: 6,
  },
  texte: { color: '#1F4E79', fontWeight: '600', fontSize: 14 },
  detail: { color: '#455A64', fontSize: 12, marginTop: 4 },
  ligneArbitrage: { marginTop: 6, flexGrow: 0 },
  arbitrage: { color: '#8A5A00', fontSize: 12, marginRight: 12 },
});
