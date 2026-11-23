import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { z } from 'zod';

import { Bouton } from '../../src/composants/Bouton';
import { ChampTexte } from '../../src/composants/Champ';
import { resolverZod } from '../../src/hooks/resolverZod';
import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession } from '../../src/etat/magasins';
import { construireCleIdempotence } from '../../src/donnees/sqlite/outbox';
import { estErreurReseau, formaterErreur } from '../../src/domaine/erreurs';
import type { MoyenPaiement } from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * UC-04 — formulaire de demande de collecte : quantité estimée, créneau
 * (immédiat, ou jour + heures de début et de fin), moyen de paiement.
 * Double écriture (section 11) : en ligne, POST /demandes avec en-tête
 * « Idempotency-Key » ; hors réseau, la demande est enregistrée en base
 * locale ET dans l'outbox (type DEMANDE) — elle partira à la reconnexion
 * et l'écran de suivi l'affiche immédiatement (optimiste).
 * ------------------------------------------------------------------------- */

const MOYENS: Array<{ valeur: MoyenPaiement; libelle: string }> = [
  { valeur: 'MOMO', libelle: 'MTN MoMo' },
  { valeur: 'ORANGE_MONEY', libelle: 'Orange Money' },
  { valeur: 'ESPECES', libelle: 'Espèces' },
  { valeur: 'POINTS', libelle: 'Points' },
];

const schemaFormulaire = z
  .object({
    quantiteEstimee: z.coerce
      .number({ invalid_type_error: 'Saisissez un nombre.' })
      .int('Nombre entier attendu.')
      .min(1, 'Entre 1 et 50 sacs.')
      .max(50, 'Entre 1 et 50 sacs.'),
    immediate: z.boolean(),
    jour: z.enum(['aujourdhui', 'demain']).optional(),
    // Heures exigées seulement pour un créneau choisi (masquées en collecte immédiate).
    heureDebut: z.string(),
    heureFin: z.string(),
    moyenPaiement: z.enum(['MOMO', 'ORANGE_MONEY', 'ESPECES', 'POINTS']),
  })
  .refine((valeurs) => valeurs.immediate || valeurs.jour !== undefined, {
    message: 'Choisissez le jour du créneau.',
    path: ['jour'],
  })
  .refine((valeurs) => valeurs.immediate || /^\d{2}:\d{2}$/.test(valeurs.heureDebut), {
    message: 'Format HH:MM attendu (ex. 14:30).',
    path: ['heureDebut'],
  })
  .refine((valeurs) => valeurs.immediate || /^\d{2}:\d{2}$/.test(valeurs.heureFin), {
    message: 'Format HH:MM attendu (ex. 16:30).',
    path: ['heureFin'],
  });

type Formulaire = z.infer<typeof schemaFormulaire>;

/** Construit le créneau (instants ISO) à partir du jour et des heures. */
export function construireCreneau(
  maintenant: Date,
  jour: 'aujourdhui' | 'demain',
  heureDebut: string,
  heureFin: string,
): { debut: Date; fin: Date } | null {
  const analyse = /^(\d{2}):(\d{2})$/;
  const debutAnalyse = analyse.exec(heureDebut);
  const finAnalyse = analyse.exec(heureFin);
  if (!debutAnalyse || !finAnalyse) {
    return null;
  }
  const [hDebut, mDebut] = [Number(debutAnalyse[1]), Number(debutAnalyse[2])];
  const [hFin, mFin] = [Number(finAnalyse[1]), Number(finAnalyse[2])];
  if (hDebut > 23 || mDebut > 59 || hFin > 23 || mFin > 59) {
    return null;
  }
  const base = new Date(maintenant);
  if (jour === 'demain') {
    base.setDate(base.getDate() + 1);
  }
  const debut = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hDebut, mDebut);
  const fin = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hFin, mFin);
  if (jour === 'aujourdhui' && debut.getTime() <= maintenant.getTime()) {
    // Un créneau « aujourd'hui » déjà passé bascule sur demain (erreur sinon).
    debut.setDate(debut.getDate() + 1);
    fin.setDate(fin.getDate() + 1);
  }
  return { debut, fin };
}

export default function EcranDemande() {
  const { t } = useTranslation();
  const router = useRouter();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const profil = useQuery({
    queryKey: ['profil'],
    queryFn: () => conteneur?.api.profilMenage(),
    enabled: Boolean(conteneur && session),
  });
  const domiciles = profil.data?.domiciles ?? [];

  const [enCours, setEnCours] = useState(false);

  const formulaire = useForm<Formulaire>({
    resolver: resolverZod(schemaFormulaire),
    defaultValues: {
      quantiteEstimee: 1,
      immediate: true,
      jour: undefined,
      heureDebut: '',
      heureFin: '',
      moyenPaiement: 'MOMO',
    },
  });
  const valeurs = formulaire.watch();

  const soumettre = formulaire.handleSubmit(async (valeursForm) => {
    if (!conteneur || !session || domiciles.length === 0) {
      Alert.alert(t('commun.erreur'), t('demande.domicileManquant'));
      return;
    }
    const domicile = domiciles[0];
    const maintenant = new Date();
    const creneau = valeursForm.immediate
      ? {
          debut: maintenant,
          fin: new Date(maintenant.getTime() + 2 * 60 * 60 * 1000),
        }
      : construireCreneau(
          maintenant,
          valeursForm.jour ?? 'demain',
          valeursForm.heureDebut,
          valeursForm.heureFin,
        );
    if (!creneau) {
      Alert.alert(t('commun.erreur'), t('demande.creneauInvalide'));
      return;
    }
    if (
      !valeursForm.immediate &&
      creneau.debut.getTime() < maintenant.getTime() + 2 * 60 * 60 * 1000
    ) {
      Alert.alert(t('commun.erreur'), t('demande.creneauTropTot'));
      return;
    }

    setEnCours(true);
    try {
      // Voie en ligne : clé d'idempotence en en-tête (règle n° 12).
      const reponse = await conteneur.api.creerDemande(
        {
          domicileId: domicile.id,
          immediate: valeursForm.immediate,
          creneau: {
            debut: creneau.debut.toISOString(),
            fin: creneau.fin.toISOString(),
          },
          quantiteEstimee: valeursForm.quantiteEstimee,
          moyenPaiement: valeursForm.moyenPaiement,
        },
        construireCleIdempotence('dem', maintenant.getTime(), 1),
      );
      router.replace(`/(menage)/suivi/${reponse.demande.id}`);
    } catch (erreur) {
      if (estErreurReseau(erreur)) {
        // Voie hors ligne : écriture locale + outbox (type DEMANDE).
        try {
          const locale = await conteneur.cas.demanderCollecte.executer({
            menageId: session.utilisateurId,
            domicileId: domicile.id,
            quantiteEstimee: valeursForm.quantiteEstimee,
            immediate: valeursForm.immediate,
            creneau: valeursForm.immediate ? undefined : creneau,
            moyenPaiement: valeursForm.moyenPaiement,
          });
          Alert.alert(
            t('demande.enregistree'),
            t('demande.enregistreeDetail'),
          );
          router.replace(`/(menage)/suivi/${locale.id}`);
        } catch (erreurLocale) {
          Alert.alert(t('commun.erreur'), formaterErreur(erreurLocale, t('commun.erreurInconnue')));
        }
      } else {
        Alert.alert(t('commun.erreur'), formaterErreur(erreur, t('commun.erreurInconnue')));
      }
    } finally {
      setEnCours(false);
    }
  });

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      {domiciles.length === 0 ? (
        <Text style={styles.avertissement}>{t('demande.domicileManquant')}</Text>
      ) : (
        <Text style={styles.information}>
          {t('demande.domicile')} : {domiciles[0].repereAcces}
        </Text>
      )}

      <ChampTexte
        libelle={t('demande.quantite')}
        sorte="nombre"
        aide={t('demande.quantiteAide')}
        erreur={formulaire.formState.errors.quantiteEstimee?.message}
        onChangeText={(valeur) => formulaire.setValue('quantiteEstimee', Number(valeur))}
        value={String(formulaire.watch('quantiteEstimee'))}
      />

      <Text style={styles.libelle}>{t('demande.creneauPersonnalise')}</Text>
      <Pressable
        style={[styles.creneauChoix, valeurs.immediate ? styles.creneauActif : null]}
        onPress={() => formulaire.setValue('immediate', true, { shouldValidate: true })}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: valeurs.immediate }}
      >
        <Text style={styles.libelleChoix}>{t('demande.immediate')}</Text>
      </Pressable>
      <Pressable
        style={[styles.creneauChoix, !valeurs.immediate ? styles.creneauActif : null]}
        onPress={() => formulaire.setValue('immediate', false, { shouldValidate: true })}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: !valeurs.immediate }}
      >
        <Text style={styles.libelleChoix}>{t('demande.creneauPersonnalise')}</Text>
      </Pressable>

      {!valeurs.immediate ? (
        <>
          <View style={styles.ligneJours}>
            <Bouton
              titre={t('demande.aujourdhui')}
              compact
              variante={valeurs.jour === 'aujourdhui' ? 'primaire' : 'secondaire'}
              onPress={() => formulaire.setValue('jour', 'aujourdhui', { shouldValidate: true })}
            />
            <Bouton
              titre={t('demande.demain')}
              compact
              variante={valeurs.jour === 'demain' ? 'primaire' : 'secondaire'}
              onPress={() => formulaire.setValue('jour', 'demain', { shouldValidate: true })}
            />
          </View>
          {formulaire.formState.errors.jour?.message ? (
            <Text style={styles.erreur}>{formulaire.formState.errors.jour.message}</Text>
          ) : null}
          <View style={styles.ligneJours}>
            <View style={styles.champHeure}>
              <ChampTexte
                libelle={t('demande.heureDebut')}
                placeholder="08:00"
                erreur={formulaire.formState.errors.heureDebut?.message}
                onChangeText={(valeur) => formulaire.setValue('heureDebut', valeur)}
                value={formulaire.watch('heureDebut')}
              />
            </View>
            <View style={styles.champHeure}>
              <ChampTexte
                libelle={t('demande.heureFin')}
                placeholder="10:00"
                erreur={formulaire.formState.errors.heureFin?.message}
                onChangeText={(valeur) => formulaire.setValue('heureFin', valeur)}
                value={formulaire.watch('heureFin')}
              />
            </View>
          </View>
        </>
      ) : null}

      <Text style={styles.libelle}>{t('demande.moyenPaiement')}</Text>
      <View style={styles.ligneJours}>
        {MOYENS.map((moyen) => (
          <Bouton
            key={moyen.valeur}
            titre={t(`demande.moyens.${moyen.valeur}`)}
            compact
            variante={valeurs.moyenPaiement === moyen.valeur ? 'primaire' : 'secondaire'}
            onPress={() => formulaire.setValue('moyenPaiement', moyen.valeur)}
          />
        ))}
      </View>

      <Bouton titre={t('demande.envoyer')} onPress={() => void soumettre()} enCours={enCours} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  information: { color: '#37474F', marginBottom: 10 },
  avertissement: { color: '#B3261E', marginBottom: 10 },
  libelle: { fontSize: 15, fontWeight: '600', color: '#263238', marginTop: 12, marginBottom: 6 },
  creneauChoix: {
    borderWidth: 1,
    borderColor: '#B0BEC5',
    borderRadius: 8,
    padding: 12,
    marginVertical: 4,
    backgroundColor: '#FFFFFF',
  },
  creneauActif: { borderColor: '#1F4E79', backgroundColor: '#E8F0F8' },
  libelleChoix: { color: '#37474F' },
  ligneJours: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  champHeure: { flex: 1, minWidth: 120 },
  erreur: { color: '#B3261E', fontSize: 13, marginTop: 4 },
});
