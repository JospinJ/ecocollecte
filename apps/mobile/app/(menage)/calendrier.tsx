import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Bouton } from '../../src/composants/Bouton';
import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession } from '../../src/etat/magasins';
import { estErreurReseau, formaterErreur } from '../../src/domaine/erreurs';
import type { EvenementCalendrierDTO } from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * UC-05 — calendrier des passages planifiés du quartier (GET
 * /quartiers/:id/calendrier) et signal de présence
 * (POST /passages/:id/inscription) : l'opérateur sait qui sera présent,
 * les ménages reçoivent le rappel du passage.
 * Le quartier est déduit du domicile enregistré par le ménage.
 * ------------------------------------------------------------------------- */

export default function EcranCalendrier() {
  const { t } = useTranslation();
  const clientRequete = useQueryClient();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const profil = useQuery({
    queryKey: ['profil'],
    queryFn: () => conteneur?.api.profilMenage(),
    enabled: Boolean(conteneur && session),
  });

  const quartierId = profil.data?.domiciles?.[0]?.quartierId;

  const calendrier = useQuery({
    queryKey: ['calendrier', quartierId],
    queryFn: () => conteneur?.api.calendrierQuartier(String(quartierId)),
    enabled: Boolean(conteneur && quartierId),
  });

  const [inscrits, setInscrits] = useState<Set<string>>(new Set());
  const [enCours, setEnCours] = useState(false);

  const inscrire = async (evenement: EvenementCalendrierDTO) => {
    if (!conteneur) {
      return;
    }
    setEnCours(true);
    try {
      await conteneur.api.inscrirePassage(evenement.passageId);
      setInscrits((precedent) => new Set([...precedent, evenement.passageId]));
      await clientRequete.invalidateQueries({ queryKey: ['calendrier', quartierId] });
      Alert.alert(t('calendrier.inscrit'));
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur) ? t('commun.erreurReseau') : formaterErreur(erreur, t('commun.erreurInconnue')),
      );
    } finally {
      setEnCours(false);
    }
  };

  const evenements = calendrier.data ?? [];

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      <Text style={styles.sousTitre}>{t('calendrier.sousTitre')}</Text>
      {!quartierId ? <Text style={styles.avertissement}>{t('demande.domicileManquant')}</Text> : null}

      {evenements.length === 0 ? (
        <Text style={styles.aucun}>{t('calendrier.aucun')}</Text>
      ) : (
        evenements.map((evenement) => (
          <View key={evenement.passageId} style={styles.carte}>
            <Text style={styles.date}>
              {t('calendrier.plage', {
                date: new Date(evenement.date).toLocaleDateString('fr-FR'),
                plage: evenement.plage,
              })}
            </Text>
            <Text style={styles.quartier}>{evenement.quartierNom}</Text>
            <Bouton
              titre={
                inscrits.has(evenement.passageId) ? t('calendrier.inscrit') : t('calendrier.jeSeraiPresent')
              }
              compact
              variante={inscrits.has(evenement.passageId) ? 'succes' : 'secondaire'}
              desactive={inscrits.has(evenement.passageId)}
              enCours={enCours}
              onPress={() => void inscrire(evenement)}
            />
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  sousTitre: { color: '#455A64', marginBottom: 12 },
  avertissement: { color: '#B3261E', marginBottom: 10 },
  aucun: { color: '#607D8B' },
  carte: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    padding: 14,
    marginBottom: 10,
  },
  date: { fontWeight: '600', color: '#1F4E79', fontSize: 16 },
  quartier: { color: '#607D8B', marginTop: 2, marginBottom: 8 },
});
