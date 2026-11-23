import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { z } from 'zod';

import { Bouton } from '../../src/composants/Bouton';
import { AdresseServeur } from '../../src/composants/AdresseServeur';
import { ChampTexte } from '../../src/composants/Champ';
import { resolverZod } from '../../src/hooks/resolverZod';
import { useConteneur } from '../../src/hooks/useConteneur';
import { ouvrirSession } from '../../src/donnees/conteneur';
import { estErreurReseau, formaterErreur } from '../../src/domaine/erreurs';

/* ---------------------------------------------------------------------------
 * UC-02 (collecteur) — connexion par identifiants (le téléphone sert de
 * code d'accès terrain). Seuls les comptes de rôle COLLECTEUR sont admis ;
 * la session (jeton + rafraîchissement) est conservée en base locale pour
 * survivre à la fermeture de l'application et fonctionner hors ligne.
 * ------------------------------------------------------------------------- */

const schemaFormulaire = z.object({
  telephone: z
    .string()
    .regex(
      /^(\+?237)?\s?6\d{8}$/,
      'Numéro camerounais invalide (exemples : 690123456, +237690123456).',
    ),
  motDePasse: z.string().min(8, '8 caractères minimum.'),
});

type Formulaire = z.infer<typeof schemaFormulaire>;

export default function EcranConnexion() {
  const { t } = useTranslation();
  const router = useRouter();
  const conteneur = useConteneur();

  const [enCours, setEnCours] = useState(false);

  const formulaire = useForm<Formulaire>({
    resolver: resolverZod(schemaFormulaire),
    defaultValues: { telephone: '', motDePasse: '' },
  });

  const seConnecter = formulaire.handleSubmit(async (valeurs) => {
    if (!conteneur) {
      return;
    }
    setEnCours(true);
    try {
      const session = await conteneur.api.connexion({
        telephone: valeurs.telephone,
        motDePasse: valeurs.motDePasse,
      });
      if (session.role !== 'COLLECTEUR') {
        Alert.alert(t('commun.erreur'), t('auth.connexion.mauvaisRole'));
        return;
      }
      await ouvrirSession(session);
      router.replace('/(collecteur)/missions');
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur)
          ? t('commun.erreurReseau')
          : `${formaterErreur(erreur, t('commun.erreurInconnue'))}`,
      );
    } finally {
      setEnCours(false);
    }
  });

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      <Text style={styles.sousTitre}>{t('auth.connexion.sousTitre')}</Text>
      <ChampTexte
        libelle={t('commun.telephone')}
        keyboardType="phone-pad"
        placeholder="690123456"
        erreur={formulaire.formState.errors.telephone?.message}
        onChangeText={(valeur) => formulaire.setValue('telephone', valeur)}
        value={formulaire.watch('telephone')}
      />
      <ChampTexte
        libelle={t('commun.motDePasse')}
        secureTextEntry
        aide={t('auth.inscription.motDePasseAide')}
        erreur={formulaire.formState.errors.motDePasse?.message}
        onChangeText={(valeur) => formulaire.setValue('motDePasse', valeur)}
        value={formulaire.watch('motDePasse')}
      />
      <Bouton titre={t('auth.connexion.bouton')} onPress={() => void seConnecter()} enCours={enCours} />
      <Text style={styles.aide}>{t('auth.connexion.motDePasseOublie')}</Text>
      <AdresseServeur />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  sousTitre: { color: '#455A64', marginBottom: 12 },
  aide: { color: '#607D8B', textAlign: 'center', marginTop: 10 },
});
