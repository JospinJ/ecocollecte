import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Bouton } from '../../src/composants/Bouton';
import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession } from '../../src/etat/magasins';
import { estDemandeLocale } from './suivi/[id]';
import type { DemandeDTO } from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * Historique des demandes du ménage — GET /demandes (filtré serveur sur
 * le ménage courant), complété à l'écran par les demandes créées hors
 * ligne (miroir local encore non synchronisé : elles ne figurent pas
 * encore côté serveur). Tri du plus récent au plus ancien.
 * ------------------------------------------------------------------------- */

interface LigneHistorique {
  id: string;
  statut: string;
  creneauDebut: string;
  quantiteEstimee: number;
  montant: number;
  localeNonSynchronisee: boolean;
}

export default function EcranHistorique() {
  const { t } = useTranslation();
  const router = useRouter();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const demandes = useQuery({
    queryKey: ['demandes'],
    queryFn: () => conteneur?.api.listerDemandes(),
    enabled: Boolean(conteneur && session),
  });

  // Miroir local : les demandes créées hors ligne apparaissent aussi ici.
  const [locales, setLocales] = useState<LigneHistorique[]>([]);
  useEffect(() => {
    if (!conteneur || !session) {
      return;
    }
    conteneur.base
      .listerDemandesMenage(session.utilisateurId)
      .then((lignes) =>
        setLocales(
          lignes
            .filter((ligne) => ligne.localeNonSynchronisee)
            .map((ligne) => ({
              id: ligne.id,
              statut: ligne.statut,
              creneauDebut: ligne.creneauDebut,
              quantiteEstimee: ligne.quantiteEstimee,
              montant: ligne.montant,
              localeNonSynchronisee: true,
            })),
        ),
      )
      .catch(() => setLocales([]));
  }, [conteneur, session]);

  const lignesServeur: LigneHistorique[] =
    demandes.data?.elements?.map((demande: DemandeDTO) => ({
      id: demande.id,
      statut: demande.statut,
      creneauDebut: demande.creneau.debut,
      quantiteEstimee: demande.quantiteEstimee,
      montant: demande.montant,
      localeNonSynchronisee: false,
    })) ?? [];

  const toutes = [...locales.filter((l) => estDemandeLocale(l.id)), ...lignesServeur].sort((a, b) =>
    b.creneauDebut.localeCompare(a.creneauDebut),
  );

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      {toutes.length === 0 ? <Text style={styles.aucune}>{t('commun.aucuneDonnee')}</Text> : null}
      {toutes.map((ligne) => (
        <View key={ligne.id} style={styles.carte}>
          <Text style={styles.statut}>{t(`statutsDemande.${ligne.statut}`)}</Text>
          <Text style={styles.detail}>
            {new Date(ligne.creneauDebut).toLocaleString('fr-FR')} —{' '}
            {t('mission.quantite', { nombre: ligne.quantiteEstimee })}
          </Text>
          {ligne.montant > 0 ? (
            <Text style={styles.detail}>{t('historique.montant', { montant: ligne.montant })}</Text>
          ) : null}
          {ligne.localeNonSynchronisee ? (
            <Text style={styles.attente}>{t('synchronisation.operationsEnAttente', { nombre: 1 })}</Text>
          ) : null}
          <Bouton
            titre={t('historique.ouvrir')}
            compact
            variante="secondaire"
            onPress={() => router.push(`/(menage)/suivi/${ligne.id}`)}
          />
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  aucune: { color: '#607D8B' },
  carte: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    padding: 14,
    marginBottom: 10,
  },
  statut: { fontWeight: '700', color: '#1F4E79', fontSize: 16 },
  detail: { color: '#455A64', marginTop: 2 },
  attente: { color: '#8A5A00', marginTop: 4 },
});
