import { useEffect } from 'react';
import { Stack, useRootNavigationState, useRouter, useSegments } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useMagasinSession } from '../../src/etat/magasins';

/* ---------------------------------------------------------------------------
 * Disposition du groupe « ménage » — tête de navigation et protection des
 * écrans : toute route autre que l'inscription suppose une session ouverte.
 * ------------------------------------------------------------------------- */

export default function DispositionMenage() {
  const { t } = useTranslation();
  const router = useRouter();
  const segments = useSegments();
  const session = useMagasinSession((etat) => etat.session);
  // Le navigateur racine doit être monté avant toute navigation impérative.
  const navigationPrete = Boolean(useRootNavigationState()?.key);

  useEffect(() => {
    if (navigationPrete && !session && segments[segments.length - 1] !== 'inscription') {
      router.replace('/(menage)/inscription');
    }
  }, [navigationPrete, session, segments, router]);

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: '#1F4E79' },
        headerTintColor: '#FFFFFF',
        headerTitleStyle: { fontWeight: '600' },
        contentStyle: { backgroundColor: '#F5F7FA' },
      }}
    >
      <Stack.Screen name="inscription" options={{ title: t('auth.inscription.titre') }} />
      <Stack.Screen name="accueil" options={{ title: t('accueil.titre') }} />
      <Stack.Screen name="demande" options={{ title: t('demande.titre') }} />
      <Stack.Screen name="suivi/[id]" options={{ title: t('suivi.titre') }} />
      <Stack.Screen name="evaluation" options={{ title: t('evaluation.titre') }} />
      <Stack.Screen name="abonnement" options={{ title: t('abonnement.titre') }} />
      <Stack.Screen name="calendrier" options={{ title: t('calendrier.titre') }} />
      <Stack.Screen name="points" options={{ title: t('points.titre') }} />
      <Stack.Screen name="historique" options={{ title: t('historique.titre') }} />
      <Stack.Screen name="profil" options={{ title: t('profil.titre') }} />
      <Stack.Screen name="domiciles" options={{ title: t('domiciles.titre') }} />
    </Stack>
  );
}
