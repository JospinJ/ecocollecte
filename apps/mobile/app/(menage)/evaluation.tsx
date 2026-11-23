import { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Bouton } from '../../src/composants/Bouton';
import { useConteneur } from '../../src/hooks/useConteneur';
import { estErreurReseau, formaterErreur } from '../../src/domaine/erreurs';

/* ---------------------------------------------------------------------------
 * UC-08 — évaluation de la collecte : note de 1 à 5 étoiles, commentaire
 * facultatif, puis POST /demandes/:id/evaluer.
 * ------------------------------------------------------------------------- */

const NOTES = [1, 2, 3, 4, 5] as const;

export default function EcranEvaluation() {
  const { t } = useTranslation();
  const router = useRouter();
  const conteneur = useConteneur();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [note, setNote] = useState(0);
  const [commentaire, setCommentaire] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const soumettre = async () => {
    if (!conteneur || !id || note < 1) {
      setErreur(t('evaluation.note'));
      return;
    }
    setEnCours(true);
    setErreur(null);
    try {
      await conteneur.api.evaluerDemande(id, {
        note,
        commentaire: commentaire.trim() || undefined,
      });
      Alert.alert(t('evaluation.remerciement'));
      router.replace('/(menage)/accueil');
    } catch (err) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(err) ? t('commun.erreurReseau') : formaterErreur(err, t('commun.erreurInconnue')),
      );
    } finally {
      setEnCours(false);
    }
  };

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      <Text style={styles.libelle}>{t('evaluation.note')}</Text>
      <View style={styles.etoiles}>
        {NOTES.map((valeur) => (
          <Pressable
            key={valeur}
            accessibilityRole="checkbox"
            accessibilityLabel={`${valeur}`}
            accessibilityState={{ checked: note >= valeur }}
            style={[styles.etoile, note >= valeur ? styles.etoileActive : null]}
            onPress={() => setNote(valeur)}
          >
            <Text style={[styles.symboleEtoile, note >= valeur ? styles.symboleActif : null]}>
              {valeur}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.libelle}>{t('evaluation.commentaire')}</Text>
      <TextInput
        style={styles.zone}
        multiline
        maxLength={500}
        value={commentaire}
        onChangeText={setCommentaire}
        placeholderTextColor="#8A8A8A"
      />
      {erreur ? <Text style={styles.erreur}>{erreur}</Text> : null}

      <Bouton titre={t('evaluation.bouton')} onPress={() => void soumettre()} enCours={enCours} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  libelle: { fontSize: 15, fontWeight: '600', color: '#263238', marginTop: 10, marginBottom: 6 },
  etoiles: { flexDirection: 'row', gap: 8 },
  etoile: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: '#B0BEC5',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  etoileActive: { backgroundColor: '#1F4E79', borderColor: '#1F4E79' },
  symboleEtoile: { fontSize: 20, color: '#455A64', fontWeight: '700' },
  symboleActif: { color: '#FFFFFF' },
  zone: {
    borderWidth: 1,
    borderColor: '#B0BEC5',
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    padding: 12,
    minHeight: 110,
    textAlignVertical: 'top',
    fontSize: 15,
    color: '#263238',
  },
  erreur: { color: '#B3261E', marginTop: 6 },
});
