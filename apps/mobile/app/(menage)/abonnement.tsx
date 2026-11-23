import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Bouton } from '../../src/composants/Bouton';
import { useConteneur } from '../../src/hooks/useConteneur';
import { useMagasinSession } from '../../src/etat/magasins';
import { construireCleIdempotence } from '../../src/donnees/sqlite/outbox';
import { estErreurReseau, formaterErreur } from '../../src/domaine/erreurs';

/* ---------------------------------------------------------------------------
 * UC-06 — souscription d'un abonnement : catalogue des formules
 * (GET /formules), choix du domicile et du moyen de paiement, puis
 * POST /abonnements (clé d'idempotence en en-tête). La réponse contient
 * l'abonnement et le paiement : la passerelle SIMULÉE confirme après
 * quelques secondes — l'écran sonde GET /paiements/:id jusqu'au statut
 * terminal (CONFIRME ou ECHOUE).
 * ------------------------------------------------------------------------- */

const MOYENS: Array<{ valeur: 'MOMO' | 'ORANGE_MONEY' | 'ESPECES'; libelle: string }> = [
  { valeur: 'MOMO', libelle: 'MTN MoMo' },
  { valeur: 'ORANGE_MONEY', libelle: 'Orange Money' },
  { valeur: 'ESPECES', libelle: 'Espèces' },
];

export default function EcranAbonnement() {
  const { t } = useTranslation();
  const clientRequete = useQueryClient();
  const conteneur = useConteneur();
  const session = useMagasinSession((etat) => etat.session);

  const formules = useQuery({
    queryKey: ['formules'],
    queryFn: () => conteneur?.api.formules(),
    enabled: Boolean(conteneur && session),
  });
  const profil = useQuery({
    queryKey: ['profil'],
    queryFn: () => conteneur?.api.profilMenage(),
    enabled: Boolean(conteneur && session),
  });

  const domiciles = profil.data?.domiciles ?? [];
  const [formuleId, setFormuleId] = useState<string | null>(null);
  const [domicileId, setDomicileId] = useState<string | null>(null);
  const [moyen, setMoyen] = useState<'MOMO' | 'ORANGE_MONEY' | 'ESPECES'>('MOMO');
  const [etatPaiement, setEtatPaiement] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const souscrire = async () => {
    if (!conteneur || !session) {
      return;
    }
    if (!formuleId || (domiciles.length > 0 && !domicileId)) {
      Alert.alert(t('commun.erreur'), t('abonnement.formules'));
      return;
    }
    setEnCours(true);
    setEtatPaiement(null);
    try {
      const reponse = await conteneur.api.souscrireAbonnement(
        {
          formuleId,
          domicileId: domicileId ?? domiciles[0]?.id ?? '',
          moyenPaiement: moyen,
        },
        construireCleIdempotence('abo', Date.now(), 1),
      );
      // Sonde du paiement simulé : CONFIRME arrive après quelques secondes.
      let statut = reponse.paiement?.statut ?? 'INITIE';
      for (let tentative = 0; tentative < 12 && (statut === 'INITIE' || statut === 'EN_COURS'); tentative += 1) {
        setEtatPaiement(t('abonnement.paiementEnCours'));
        await new Promise((resolution) => setTimeout(resolution, 1500));
        const paiement = await conteneur.api.consulterPaiement(reponse.paiement.id);
        statut = paiement.statut;
      }
      setEtatPaiement(
        statut === 'CONFIRME'
          ? t('abonnement.paiementConfirme')
          : t('abonnement.paiementEchoue', { raison: t(`abonnement.statuts.${statut}`) }),
      );
      if (statut === 'CONFIRME') {
        await clientRequete.invalidateQueries({ queryKey: ['profil'] });
      }
    } catch (erreur) {
      Alert.alert(
        t('commun.erreur'),
        estErreurReseau(erreur) ? t('commun.erreurReseau') : formaterErreur(erreur, t('commun.erreurInconnue')),
      );
    } finally {
      setEnCours(false);
    }
  };

  return (
    <ScrollView style={styles.racine} contentContainerStyle={styles.contenu}>
      <Text style={styles.sousTitre}>{t('abonnement.sousTitre')}</Text>

      <Text style={styles.libelle}>{t('abonnement.formules')}</Text>
      {formules.data?.map((formule) => (
        <Bouton
          key={formule.id}
          titre={`${formule.libelle} — ${t('abonnement.collectesIncluses', { nombre: formule.collectesIncluses })} — ${t('commun.fcfa', { montant: formule.prix })}`}
          compact
          variante={formuleId === formule.id ? 'primaire' : 'secondaire'}
          onPress={() => setFormuleId(formule.id)}
        />
      ))}

      {domiciles.length > 0 ? (
        <>
          <Text style={styles.libelle}>{t('abonnement.domicile')}</Text>
          <View style={styles.ligne}>
            {domiciles.map((domicile) => (
              <Bouton
                key={domicile.id}
                titre={domicile.repereAcces}
                compact
                variante={domicileId === domicile.id ? 'primaire' : 'secondaire'}
                onPress={() => setDomicileId(domicile.id)}
              />
            ))}
          </View>
        </>
      ) : (
        <Text style={styles.avertissement}>{t('demande.domicileManquant')}</Text>
      )}

      <Text style={styles.libelle}>{t('abonnement.moyenPaiement')}</Text>
      <View style={styles.ligne}>
        {MOYENS.map((candidat) => (
          <Bouton
            key={candidat.valeur}
            titre={t(`demande.moyens.${candidat.valeur}`)}
            compact
            variante={moyen === candidat.valeur ? 'primaire' : 'secondaire'}
            onPress={() => setMoyen(candidat.valeur)}
          />
        ))}
      </View>

      <Bouton titre={t('abonnement.souscrire')} onPress={() => void souscrire()} enCours={enCours} />
      {etatPaiement ? <Text style={styles.paiement}>{etatPaiement}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  racine: { backgroundColor: '#F5F7FA' },
  contenu: { padding: 20 },
  sousTitre: { color: '#455A64', marginBottom: 10 },
  libelle: { fontSize: 15, fontWeight: '600', color: '#263238', marginTop: 12, marginBottom: 6 },
  ligne: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  avertissement: { color: '#B3261E', marginVertical: 8 },
  paiement: { color: '#2E7D32', fontWeight: '600', marginTop: 8 },
});
