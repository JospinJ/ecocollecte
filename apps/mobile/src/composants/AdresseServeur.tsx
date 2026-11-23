import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { Bouton } from './Bouton';
import { ChampTexte } from './Champ';
import { definirAdresseServeur } from '../donnees/conteneur';
import { useConteneur } from '../hooks/useConteneur';

/* ---------------------------------------------------------------------------
 * Adresse de l'API — affichée sous les formulaires de connexion. En
 * démonstration, l'API tourne sur un poste du réseau local dont l'adresse
 * change avec le Wi-Fi : elle se corrige ici sans recompiler l'APK.
 * L'adresse saisie est testée (GET /formules) avant d'être mémorisée.
 * ------------------------------------------------------------------------- */

const DELAI_TEST_MS = 8000;

/** Vrai si l'API répond à cette adresse (toute réponse HTTP prouve sa présence). */
async function serveurJoignable(adresse: string): Promise<boolean> {
  const controleur = new AbortController();
  const minuterie = setTimeout(() => controleur.abort(), DELAI_TEST_MS);
  try {
    await fetch(`${adresse.replace(/\/$/, '')}/formules`, { signal: controleur.signal });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(minuterie);
  }
}

export function AdresseServeur() {
  const { t } = useTranslation();
  const conteneur = useConteneur();
  const [ouvert, setOuvert] = useState(false);
  const [adresse, setAdresse] = useState('');
  const [enCours, setEnCours] = useState(false);

  useEffect(() => {
    if (conteneur) {
      setAdresse(conteneur.api.adresseServeur());
    }
  }, [conteneur]);

  const enregistrer = async () => {
    const saisie = adresse.trim();
    if (!/^https?:\/\/.+/.test(saisie)) {
      Alert.alert(t('commun.erreur'), t('serveur.formatInvalide'));
      return;
    }
    setEnCours(true);
    try {
      if (!(await serveurJoignable(saisie))) {
        Alert.alert(t('commun.erreur'), t('serveur.injoignable', { adresse: saisie }));
        return;
      }
      await definirAdresseServeur(saisie);
      setOuvert(false);
      Alert.alert(t('serveur.titre'), t('serveur.enregistree'));
    } finally {
      setEnCours(false);
    }
  };

  if (!conteneur) {
    return null;
  }

  return (
    <View style={styles.bloc}>
      <Text style={styles.texte}>
        {t('serveur.actuelle', { adresse: conteneur.api.adresseServeur() })}
      </Text>
      {ouvert ? (
        <>
          <ChampTexte
            libelle={t('serveur.titre')}
            aide={t('serveur.aide')}
            value={adresse}
            onChangeText={setAdresse}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
          <Bouton titre={t('serveur.tester')} onPress={() => void enregistrer()} enCours={enCours} />
        </>
      ) : (
        <Bouton titre={t('serveur.modifier')} variante="texte" onPress={() => setOuvert(true)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { marginTop: 24, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#CFD8DC' },
  texte: { color: '#607D8B', fontSize: 12, textAlign: 'center' },
});
