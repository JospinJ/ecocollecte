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
import { formaterErreur, estErreurReseau } from '../../src/domaine/erreurs';
import { Telephone } from '@ecocollecte/noyau';

/* ---------------------------------------------------------------------------
 * UC-01 — inscription du ménage : formulaire (nom, téléphone camerounais,
 * mot de passe), puis vérification du code OTP reçu par SMS. En mode
 * démonstration, l'adaptateur SMS simulé renvoie le code dans la réponse :
 * il est affiché pour permettre le parcours complet sans passerelle réelle.
 * L'activation achevée, la connexion est ouverte automatiquement.
 * Un ménage déjà inscrit passe par l'étape « connexion » du même écran.
 * ------------------------------------------------------------------------- */

const schemaFormulaire = z.object({
  nom: z
    .string()
    .min(2, 'Le nom doit contenir au moins 2 caractères.')
    .max(120, 'Le nom est trop long (120 caractères maximum).'),
  telephone: z
    .string()
    .regex(
      /^(\+?237)?\s?6\d{8}$/,
      'Numéro camerounais invalide (exemples : 690123456, +237690123456).',
    ),
  motDePasse: z.string().min(8, '8 caractères minimum.').max(128, 'Mot de passe trop long.'),
});

const schemaOtp = z.object({
  code: z.string().length(6, 'Le code comporte 6 chiffres.'),
});

const schemaConnexion = schemaFormulaire.omit({ nom: true });

type Formulaire = z.infer<typeof schemaFormulaire>;
type FormulaireConnexion = z.infer<typeof schemaConnexion>;
type FormulaireOtp = z.infer<typeof schemaOtp>;

export default function EcranInscription() {
  const { t } = useTranslation();
  const router = useRouter();
  const conteneur = useConteneur();

  const [etape, setEtape] = useState<'coordonnees' | 'otp' | 'connexion'>('coordonnees');
  const [identifiants, setIdentifiants] = useState<Formulaire | null>(null);
  const [codeDemo, setCodeDemo] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const formulaire = useForm<Formulaire>({
    resolver: resolverZod(schemaFormulaire),
    defaultValues: { nom: '', telephone: '', motDePasse: '' },
  });
  const formulaireOtp = useForm<FormulaireOtp>({
    resolver: resolverZod(schemaOtp),
    defaultValues: { code: '' },
  });
  const formulaireConnexion = useForm<FormulaireConnexion>({
    resolver: resolverZod(schemaConnexion),
    defaultValues: { telephone: '', motDePasse: '' },
  });

  const seConnecter = formulaireConnexion.handleSubmit(async (valeurs) => {
    if (!conteneur) {
      return;
    }
    setEnCours(true);
    try {
      const session = await conteneur.api.connexion({
        telephone: Telephone.creer(valeurs.telephone).valeur,
        motDePasse: valeurs.motDePasse,
      });
      if (session.role !== 'MENAGE') {
        Alert.alert(t('commun.erreur'), t('auth.inscription.mauvaisRole'));
        return;
      }
      await ouvrirSession(session);
      router.replace('/(menage)/accueil');
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur)
          ? t('commun.erreurReseau')
          : formaterErreur(erreur, t('commun.erreurInconnue')),
      );
    } finally {
      setEnCours(false);
    }
  });

  const creerCompte = formulaire.handleSubmit(async (valeurs) => {
    if (!conteneur) {
      return;
    }
    setEnCours(true);
    try {
      const reponse = await conteneur.api.inscription({
        nom: valeurs.nom,
        telephone: valeurs.telephone,
        motDePasse: valeurs.motDePasse,
        role: 'MENAGE',
      });
      setIdentifiants(valeurs);
      setCodeDemo(reponse.codeOtpDemo ?? null);
      setEtape('otp');
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur)
          ? t('commun.erreurReseau')
          : `${formaterErreur(erreur, t('commun.erreurInconnue'))}\n${t('commun.erreurInconnue')}`,
      );
    } finally {
      setEnCours(false);
    }
  });

  const verifierOtp = formulaireOtp.handleSubmit(async (valeurs) => {
    if (!conteneur || !identifiants) {
      return;
    }
    setEnCours(true);
    try {
      const telephone = Telephone.creer(identifiants.telephone).valeur;
      await conteneur.api.verifierOtp({ telephone, code: valeurs.code });
      // Compte activé : ouverture immédiate de la session (UC-02).
      const session = await conteneur.api.connexion({
        telephone,
        motDePasse: identifiants.motDePasse,
      });
      if (session.role !== 'MENAGE') {
        throw new Error(t('auth.connexion.mauvaisRole'));
      }
      await ouvrirSession(session);
      router.replace('/(menage)/accueil');
    } catch (erreur) {
      Alert.alert(t('commun.erreur'), formaterErreur(erreur, t('commun.erreurInconnue')));
    } finally {
      setEnCours(false);
    }
  });

  if (etape === 'connexion') {
    return (
      <ScrollView contentContainerStyle={styles.contenu} style={styles.racine}>
        <Text style={styles.sousTitre}>{t('auth.inscription.connexionSousTitre')}</Text>
        <ChampTexte
          libelle={t('commun.telephone')}
          placeholder="690123456"
          keyboardType="phone-pad"
          erreur={formulaireConnexion.formState.errors.telephone?.message}
          onChangeText={(valeur) => formulaireConnexion.setValue('telephone', valeur)}
          value={formulaireConnexion.watch('telephone')}
        />
        <ChampTexte
          libelle={t('commun.motDePasse')}
          secureTextEntry
          erreur={formulaireConnexion.formState.errors.motDePasse?.message}
          onChangeText={(valeur) => formulaireConnexion.setValue('motDePasse', valeur)}
          value={formulaireConnexion.watch('motDePasse')}
        />
        <Bouton titre={t('auth.connexion.bouton')} onPress={() => void seConnecter()} enCours={enCours} />
        <Bouton
          titre={t('auth.inscription.pasEncoreClient')}
          variante="texte"
          onPress={() => setEtape('coordonnees')}
        />
        <AdresseServeur />
      </ScrollView>
    );
  }

  if (etape === 'otp') {
    return (
      <ScrollView contentContainerStyle={styles.contenu} style={styles.racine}>
        <Text style={styles.sousTitre}>
          {t('auth.inscription.otpSousTitre', {
            telephone: identifiants ? Telephone.creer(identifiants.telephone).valeur : '',
          })}
        </Text>
        {codeDemo ? (
          <Text style={styles.encartDemo}>{t('auth.inscription.codeDemo', { code: codeDemo })}</Text>
        ) : null}
        <ChampTexte
          libelle={t('auth.inscription.codeOtp')}
          sorte="code"
          erreur={formulaireOtp.formState.errors.code?.message}
          onChangeText={(valeur) => formulaireOtp.setValue('code', valeur)}
          value={formulaireOtp.watch('code')}
        />
        <Bouton titre={t('auth.inscription.verifier')} onPress={() => void verifierOtp()} enCours={enCours} />
        <Bouton
          titre={t('commun.retour')}
          variante="texte"
          onPress={() => setEtape('coordonnees')}
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.contenu} style={styles.racine}>
      <Text style={styles.sousTitre}>{t('auth.inscription.sousTitre')}</Text>
      <ChampTexte
        libelle={t('commun.nom')}
        placeholder="Ex. Ngo Bala"
        erreur={formulaire.formState.errors.nom?.message}
        onChangeText={(valeur) => formulaire.setValue('nom', valeur)}
        value={formulaire.watch('nom')}
      />
      <ChampTexte
        libelle={t('commun.telephone')}
        placeholder="690123456"
        keyboardType="phone-pad"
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
      <Bouton titre={t('auth.inscription.bouton')} onPress={() => void creerCompte()} enCours={enCours} />
      <Bouton
        titre={t('auth.inscription.dejaClient')}
        variante="texte"
        onPress={() => setEtape('connexion')}
      />
      <AdresseServeur />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  sousTitre: { color: '#455A64', marginBottom: 12, fontSize: 15 },
  encartDemo: {
    backgroundColor: '#E8F5E9',
    borderColor: '#2E7D32',
    borderWidth: 1,
    borderRadius: 8,
    color: '#1B5E20',
    padding: 10,
    marginBottom: 12,
    fontWeight: '600',
  },
});
