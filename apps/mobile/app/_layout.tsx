import { useEffect, useState, type ReactNode } from 'react';
import { Redirect, Stack, useSegments } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import '../src/i18n';
import '../src/web/alerte';
import { useReseau } from '../src/hooks/useReseau';
import { rafraichirCompteurOutbox, restaurerSession } from '../src/donnees/conteneur';
import { lireVariante, useMagasinSession } from '../src/etat/magasins';

/* ---------------------------------------------------------------------------
 * Disposition racine — fournisseurs (i18next, TanStack Query), surveillance
 * du réseau (reconnexion = rejeu de la file d'envoi) et GATE DE VARIANTE :
 * les routes du groupe (menage) ne sont accessibles que lorsque
 * APP_VARIANT=menage, celles du groupe (collecteur) que lorsque
 * APP_VARIANT=collecteur (la variante « unique » ouvre les deux). L'appareil ne peut jamais ouvrir « l'autre »
 * application compilée.
 * ------------------------------------------------------------------------- */

function PorteVariante({ children: enfants }: { children: ReactNode }) {
  const segments = useSegments();
  const variante = lireVariante();
  const groupe = segments[0];

  if (groupe === '(menage)' && variante === 'collecteur') {
    return <Redirect href="/" />;
  }
  if (groupe === '(collecteur)' && variante === 'menage') {
    return <Redirect href="/" />;
  }
  return <>{enfants}</>;
}

export default function DispositionRacine() {
  useReseau();

  const [clientRequete] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false },
        },
      }),
  );

  // Restauration de la session persistée + compteur de la file d'envoi :
  // app/index.tsx attend « pret » avant d'aiguiller vers l'écran d'accueil.
  const [pret, setPret] = useState(false);
  useEffect(() => {
    let actif = true;
    void (async () => {
      try {
        await restaurerSession();
        await rafraichirCompteurOutbox();
      } catch {
        /* la session persistée est illisible : on repart de l'écran d'accueil */
      } finally {
        if (actif) {
          setPret(true);
        }
      }
    })();
    return () => {
      actif = false;
    };
  }, []);

  const session = useMagasinSession((etat) => etat.session);

  return (
    <QueryClientProvider client={clientRequete}>
      <StatusBar style="light" />
      <PorteVariante>
        {pret ? (
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: '#1F4E79' },
              headerTintColor: '#FFFFFF',
              headerTitleStyle: { fontWeight: '600' },
              contentStyle: { backgroundColor: '#F5F7FA' },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="(menage)" options={{ headerShown: false }} />
            <Stack.Screen name="(collecteur)" options={{ headerShown: false }} />
          </Stack>
        ) : (
          <View style={styles.demarrage}>
            <Text style={styles.titre}>EcoCollecte</Text>
            {session ? null : <ActivityIndicator color="#FFFFFF" />}
          </View>
        )}
      </PorteVariante>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  demarrage: {
    flex: 1,
    backgroundColor: '#1F4E79',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titre: { color: '#FFFFFF', fontSize: 26, fontWeight: '700', marginBottom: 16 },
});
