import { useEffect } from 'react';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { BandeauSync } from '../../src/composants/BandeauSync';
import { useMagasinSession } from '../../src/etat/magasins';

/* ---------------------------------------------------------------------------
 * Disposition du groupe « collecteur » — tête de navigation, protection des
 * écrans (toute route autre que la connexion suppose une session) et
 * BANDEAU DE SYNCHRONISATION visible sur tous les écrans : nombre
 * d'opérations en attente d'envoi, état hors ligne, arbitrage.
 * ------------------------------------------------------------------------- */

export default function DispositionCollecteur() {
  const { t } = useTranslation();
  const router = useRouter();
  const segments = useSegments();
  const session = useMagasinSession((etat) => etat.session);
  // Le navigateur racine doit être monté avant toute navigation impérative.
  const navigationPrete = Boolean(useRootNavigationState()?.key);

  useEffect(() => {
    if (navigationPrete && !session && segments[segments.length - 1] !== 'connexion') {
      router.replace('/(collecteur)/connexion');
    }
  }, [navigationPrete, session, segments, router]);

  return (
    <View style={{ flex: 1 }}>
      <BandeauSync />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#1F4E79' },
          headerTintColor: '#FFFFFF',
          headerTitleStyle: { fontWeight: '600' },
          contentStyle: { backgroundColor: '#F5F7FA' },
        }}
      >
        <Stack.Screen name="connexion" options={{ title: t('auth.connexion.titre') }} />
        <Stack.Screen name="disponibilite" options={{ title: t('disponibilite.titre') }} />
        <Stack.Screen name="missions" options={{ title: t('missions.titre') }} />
        <Stack.Screen name="mission/[id]" options={{ title: t('mission.titre') }} />
        <Stack.Screen name="collecte" options={{ title: t('collecte.titre') }} />
        <Stack.Screen name="difficulte" options={{ title: t('difficulte.titre') }} />
        <Stack.Screen name="performances" options={{ title: t('performances.titre') }} />
      </Stack>
    </View>
  );
}
