import { useEffect } from 'react';
import { useRootNavigationState, useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Bouton } from '../src/composants/Bouton';

import { lireVariante, useMagasinSession } from '../src/etat/magasins';

/* ---------------------------------------------------------------------------
 * Aiguillage initial — selon la variante de compilation (extra.variante) :
 *  - ménage    : inscription (ou accueil si une session est restaurée) ;
 *  - collecteur : connexion (ou missions si une session est restaurée).
 * La session est restaurée par la disposition racine avant le premier rendu
 * de cet écran (drapeau « pret » dans app/_layout.tsx).
 * ------------------------------------------------------------------------- */

export default function Aiguillage() {
  const { t } = useTranslation();
  const router = useRouter();
  const variante = lireVariante();
  const session = useMagasinSession((etat) => etat.session);
  // Le navigateur racine doit être monté avant toute navigation impérative.
  const navigationPrete = Boolean(useRootNavigationState()?.key);

  useEffect(() => {
    if (!navigationPrete) {
      return;
    }
    if (variante === 'unique') {
      // Une session restaurée décide du profil ; sinon l'écran de choix reste affiché.
      if (session?.role === 'COLLECTEUR') {
        router.replace('/(collecteur)/missions');
      } else if (session?.role === 'MENAGE') {
        router.replace('/(menage)/accueil');
      }
      return;
    }
    if (variante === 'collecteur') {
      router.replace(
        session && session.role === 'COLLECTEUR' ? '/(collecteur)/missions' : '/(collecteur)/connexion',
      );
      return;
    }
    router.replace(session && session.role === 'MENAGE' ? '/(menage)/accueil' : '/(menage)/inscription');
  }, [navigationPrete, variante, session, router]);

  if (variante === 'unique' && !session) {
    return (
      <View style={styles.conteneur}>
        <Text style={styles.titre}>EcoCollecte</Text>
        <Text style={styles.sousTitre}>{t('profilChoix.question')}</Text>
        <View style={styles.choix}>
          <Bouton titre={t('profilChoix.menage')} onPress={() => router.push('/(menage)/inscription')} />
          <Bouton
            titre={t('profilChoix.collecteur')}
            variante="secondaire"
            onPress={() => router.push('/(collecteur)/connexion')}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.conteneur}>
      <Text style={styles.titre}>EcoCollecte</Text>
      <Text style={styles.sousTitre}>
        {variante === 'collecteur' ? 'EcoCollecte Collecteur' : 'EcoCollecte'}
      </Text>
      <ActivityIndicator color="#1F4E79" />
    </View>
  );
}

const styles = StyleSheet.create({
  conteneur: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F5F7FA' },
  titre: { fontSize: 24, fontWeight: '700', color: '#1F4E79' },
  sousTitre: { fontSize: 14, color: '#607D8B', marginTop: 4, marginBottom: 16 },
  choix: { alignSelf: 'stretch', paddingHorizontal: 24, gap: 12 },
});
