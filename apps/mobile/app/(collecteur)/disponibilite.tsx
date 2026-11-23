import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';

import { Bouton } from '../../src/composants/Bouton';
import { useConteneur } from '../../src/hooks/useConteneur';
import {
  lireVariante,
  useMagasinDisponibilite,
  useMagasinSession,
  useMagasinSynchro,
} from '../../src/etat/magasins';
import { fermerSession, rafraichirCompteurOutbox, synchroniserMaintenant } from '../../src/donnees/conteneur';

/* ---------------------------------------------------------------------------
 * UC-12 — interrupteur de disponibilité. Le basculement est HORS LIGNE
 * d'abord : l'opération est écrite dans la file d'envoi (type
 * DISPONIBILITE) avec son horodatage de SAISIE et sa clé d'idempotence ;
 * l'interface change immédiatement (optimiste), l'outbox partira à la
 * reconnexion. La valeur est aussi mémorisée en base locale (parametres)
 * pour être restituée au prochain démarrage, même sans réseau.
 * ------------------------------------------------------------------------- */

const CLE_PARAMETRE_DISPONIBILITE = 'disponibilite_collecteur';

export default function EcranDisponibilite() {
  const { t } = useTranslation();
  const router = useRouter();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);
  const { disponible, definirDisponibilite } = useMagasinDisponibilite();
  const nombreEnAttente = useMagasinSynchro((etat) => etat.nombreOperationsEnAttente);

  // Restitution de la dernière valeur saisie (persistée en base locale).
  useEffect(() => {
    if (!conteneur) {
      return;
    }
    conteneur.base
      .lireParametre(CLE_PARAMETRE_DISPONIBILITE)
      .then((valeur) => {
        if (valeur === 'true' || valeur === 'false') {
          definirDisponibilite(valeur === 'true');
        }
      })
      .catch(() => undefined);
  }, [conteneur, definirDisponibilite]);

  const basculer = async (valeur: boolean) => {
    if (!conteneur || !session) {
      return;
    }
    // Affichage optimiste immédiat, puis écriture locale + outbox.
    definirDisponibilite(valeur);
    try {
      await conteneur.cas.basculerDisponibilite.executer(valeur);
      await conteneur.base.ecrireParametre(CLE_PARAMETRE_DISPONIBILITE, String(valeur));
      await rafraichirCompteurOutbox();
      // Meilleur effort : si le réseau est là, la file part tout de suite.
      const enLigne = useMagasinSynchro.getState().enLigne;
      if (enLigne) {
        await synchroniserMaintenant().catch(() => undefined);
      }
    } catch {
      // Écriture locale impossible (base indisponible) : retour visuel.
      definirDisponibilite(!valeur);
    }
  };

  const deconnecter = async () => {
    // Les opérations hors ligne partent avec le jeton de ce collecteur : jamais de déconnexion avant envoi.
    if (nombreEnAttente > 0) {
      Alert.alert(t('commun.erreur'), t('disponibilite.deconnexionBloquee', { nombre: nombreEnAttente }));
      return;
    }
    await fermerSession();
    router.replace(lireVariante() === 'unique' ? '/' : '/(collecteur)/connexion');
  };

  return (
    <View style={styles.conteneur}>
      <Text style={styles.interrupteur}>{t('disponibilite.interrupteur')}</Text>
      <Switch
        value={disponible}
        onValueChange={(valeur) => void basculer(valeur)}
        trackColor={{ false: '#B0BEC5', true: '#2E7D32' }}
        thumbColor={disponible ? '#FFFFFF' : '#F5F7FA'}
        accessibilityLabel={t('disponibilite.interrupteur')}
      />
      <Text style={styles.detail}>
        {disponible ? t('disponibilite.detail') : t('missions.horsLigneAcceptation')}
      </Text>
      {nombreEnAttente > 0 ? (
        <Text style={styles.attente}>
          {t('synchronisation.operationsEnAttente', { nombre: nombreEnAttente })}
        </Text>
      ) : (
        <Text style={styles.attente}>{t('synchronisation.aucuneEnAttente')}</Text>
      )}
      <Text style={styles.detail}>{t('disponibilite.horsLigneDetail')}</Text>
      <Bouton titre={t('missions.titre')} variante="secondaire" onPress={() => router.push('/(collecteur)/missions')} />
      <Bouton
        titre={t('performances.titre')}
        variante="secondaire"
        onPress={() => router.push('/(collecteur)/performances')}
      />
      <Bouton titre={t('commun.deconnexion')} variante="danger" onPress={() => void deconnecter()} />
    </View>
  );
}

const styles = StyleSheet.create({
  conteneur: { flex: 1, padding: 20, backgroundColor: '#F5F7FA' },
  interrupteur: { fontSize: 20, fontWeight: '700', color: '#1F4E79', marginBottom: 12 },
  detail: { color: '#455A64', marginTop: 10 },
  attente: { color: '#8A5A00', marginTop: 10, fontWeight: '600' },
});
