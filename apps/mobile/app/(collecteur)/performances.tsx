import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession } from '../../src/etat/magasins';
import { estErreurReseau } from '../../src/domaine/erreurs';
import type { PerformancesDTO } from '../../src/donnees/client-api';

/* ---------------------------------------------------------------------------
 * Fin de tournée — performances du jour : GET /collecteurs/moi/performances
 * (collectes, quantité totale, collectes à vérifier). Hors ligne, l'écran
 * retombe sur le comptage LOCAL des collectes saisies du jour (miroir
 * SQLite) : le collecteur connaît sa journée même sans réseau.
 * ------------------------------------------------------------------------- */

export default function EcranPerformances() {
  const { t } = useTranslation();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const performances = useQuery({
    queryKey: ['performances'],
    queryFn: () => conteneur?.api.performances(),
    enabled: Boolean(conteneur && session),
    retry: false,
    refetchInterval: 120_000,
  });

  // Comptage local (repli hors ligne et indicateur de saisies non envoyées).
  const [locales, setLocales] = useState<PerformancesDTO | null>(null);
  useEffect(() => {
    if (conteneur && session) {
      conteneur.base
        .listerCollectesDuJour(session.utilisateurId)
        .then((lignes) =>
          setLocales({
            collectes: lignes.length,
            quantiteTotale: lignes.reduce((total, ligne) => total + ligne.quantiteReelle, 0),
            aVerifier: lignes.filter((ligne) => ligne.aVerifier).length,
          }),
        )
        .catch(() => setLocales(null));
    }
  }, [conteneur, session]);

  const horsLigne = performances.isError && estErreurReseau(performances.error);
  const donnees: PerformancesDTO | null | undefined = horsLigne ? locales : performances.data;

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      <View style={styles.carteIndicateur}>
        <Text style={styles.libelle}>{t('performances.collectes')}</Text>
        <Text style={styles.valeur}>{donnees?.collectes ?? 0}</Text>
      </View>
      <View style={styles.carteIndicateur}>
        <Text style={styles.libelle}>{t('performances.quantiteTotale')}</Text>
        <Text style={styles.valeur}>{donnees?.quantiteTotale ?? 0}</Text>
      </View>
      <View style={styles.carteIndicateur}>
        <Text style={styles.libelle}>{t('performances.aVerifier')}</Text>
        <Text style={styles.valeur}>{donnees?.aVerifier ?? 0}</Text>
      </View>

      {horsLigne && locales ? (
        <Text style={styles.horsLigne}>
          {t('performances.horsLigne', { nombre: locales.collectes })}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  carteIndicateur: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    padding: 18,
    marginBottom: 12,
    alignItems: 'center',
  },
  libelle: { color: '#607D8B', fontWeight: '600', fontSize: 15 },
  valeur: { fontSize: 34, fontWeight: '700', color: '#1F4E79', marginTop: 6 },
  horsLigne: { color: '#8A5A00', marginTop: 8 },
});
