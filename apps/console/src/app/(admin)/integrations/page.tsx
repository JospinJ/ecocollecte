'use client';

/*
 * Intégrations et PANNEAU DE SIMULATION (UC-23, section 5.1 du cahier des
 * charges) — critère d'acceptation du lot 1 :
 *  - quatre boutons « forcer la prochaine transaction : succès / solde
 *    insuffisant / délai d'attente / double débit » (POST /admin/integrations/
 *    simulation { scenario }) ;
 *  - un champ « taux d'échec aléatoire » (même route, { tauxEchec } entre 0
 *    et 1) ;
 *  - l'état rafraîchi de GET /admin/integrations/etat : passerelle active,
 *    passerelles installées, scénario imposé, taux d'échec, codes OTP récents
 *    (mode démonstration) et notifications envoyées.
 *
 * Le scénario imposé prépare la PROCHAINE transaction de paiement puis est
 * consommé par la passerelle : le panneau revient alors à « aucun scénario ».
 * L'état est en mémoire côté serveur et remis à zéro au redémarrage.
 */

import { useCallback, useEffect, useState } from 'react';
import { PanneauSimulationSchema } from '@ecocollecte/contrats';
import type { EtatIntegrationsDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import {
  formaterDateHeure,
  formaterNombre,
  formaterPourcentage,
  libellePasserelle,
  libelleStatut,
} from '@/lib/format';
import { BadgeStatut } from '@/composants/BadgeStatut';
import { Chargement, MessageErreur } from '@/composants/EtatEcran';

/** Scénarios imposables à la prochaine transaction (section 5.1). */
const SCENARIOS: {
  valeur: 'SUCCES' | 'SOLDE_INSUFFISANT' | 'DELAI_ATTENTE' | 'DOUBLE_DEBIT';
  libelle: string;
  aide: string;
  style: string;
}[] = [
  {
    valeur: 'SUCCES',
    libelle: 'Succès',
    aide: 'La prochaine transaction aboutit normalement.',
    style: 'btn-secondaire',
  },
  {
    valeur: 'SOLDE_INSUFFISANT',
    libelle: 'Solde insuffisant',
    aide: 'La passerelle refuse le débit (SOLDE_INSUFFISANT).',
    style: 'btn-avertissement',
  },
  {
    valeur: 'DELAI_ATTENTE',
    libelle: "Délai d'attente",
    aide: 'La passerelle tarde puis échoue (délai dépassé).',
    style: 'btn-neutre',
  },
  {
    valeur: 'DOUBLE_DEBIT',
    libelle: 'Double débit',
    aide: 'La transaction est débitée deux fois : le remboursement est attendu.',
    style: 'btn-danger',
  },
];

export default function PageIntegrations() {
  const [etat, setEtat] = useState<EtatIntegrationsDTO | null>(null);
  const [charge, setCharge] = useState(true);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actionErreur, setActionErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  /* Taux d'échec aléatoire : saisi en pourcentage, transmis entre 0 et 1. */
  const [tauxPourcent, setTauxPourcent] = useState('0');

  const charger = useCallback(async () => {
    setErreur(null);
    try {
      const lu = await apiConsole.etatIntegrations();
      /* passerellesInstallees peut rester absent selon l'adaptateur serveur. */
      setEtat({ ...lu, passerellesInstallees: lu.passerellesInstallees ?? [] });
      setTauxPourcent(String(Math.round((lu.tauxEchec ?? 0) * 100)));
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : "Impossible de charger l'état des intégrations pour le moment.",
      );
    } finally {
      setCharge(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  /** Envoie une commande au panneau puis rafraîchit l'état affiché. */
  async function piloter(
    cle: string,
    corps: { scenario?: 'SUCCES' | 'SOLDE_INSUFFISANT' | 'DELAI_ATTENTE' | 'DOUBLE_DEBIT'; tauxEchec?: number },
  ): Promise<void> {
    setActionErreur(null);
    setMessage(null);
    const valide = PanneauSimulationSchema.safeParse(corps);
    if (!valide.success) {
      setActionErreur('Commande de simulation invalide : vérifiez le scénario ou le taux saisi.');
      return;
    }
    setEnCours(cle);
    try {
      await apiConsole.piloterSimulation(valide.data);
      await charger();
      if (corps.scenario) {
        setMessage(
          `Scénario « ${libelleStatut(corps.scenario)} » imposé à la prochaine transaction de paiement.`,
        );
      } else {
        setMessage(
          corps.tauxEchec !== undefined
            ? `Taux d'échec aléatoire fixé à ${formaterPourcentage(corps.tauxEchec * 100, 0)}.`
            : 'Aucun scénario imposé : les transactions suivent leur cours normal.',
        );
      }
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : 'La commande de simulation a échoué. Réessayez.',
      );
    } finally {
      setEnCours(null);
    }
  }

  async function appliquerTaux(): Promise<void> {
    const valeur = Number(tauxPourcent.replace(',', '.'));
    if (!Number.isFinite(valeur) || valeur < 0 || valeur > 100) {
      setActionErreur("Saisissez un taux d'échec aléatoire entre 0 et 100 %.");
      return;
    }
    await piloter('taux', { tauxEchec: valeur / 100 });
  }

  if (charge && !etat) {
    return <Chargement libelle="Chargement de l'état des intégrations…" />;
  }

  if (erreur && !etat) {
    return <MessageErreur message={erreur} onReessayer={() => void charger()} />;
  }

  if (!etat) {
    return <Chargement libelle="Préparation du panneau…" />;
  }

  return (
    <div className="flex flex-col gap-6">
      {/* --- Panneau de simulation (section 5.1) -------------------------------- */}
      <section className="carte border-l-4 border-l-accent-500 p-4">
        <h2 className="titre-section">Panneau de simulation des paiements</h2>
        <p className="mt-1 text-xs text-slate-500">
          Forcer le comportement de la prochaine transaction de la passerelle active. Le scénario
          imposé est consommé par la transaction suivante ; le taux d&apos;échec, lui, reste
          appliqué tant qu&apos;il n&apos;est pas modifié. Utile pour éprouver les parcours
          d&apos;échec, de remboursement et de relance sans mobiliser de vraies passerelles.
        </p>

        <fieldset className="mt-4">
          <legend className="text-sm font-medium text-slate-700">
            Forcer la prochaine transaction :
          </legend>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {SCENARIOS.map((scenario) => (
              <div key={scenario.valeur} className="flex flex-col gap-1 rounded-md border border-slate-200 p-3">
                <button
                  type="button"
                  className={scenario.style}
                  disabled={enCours !== null}
                  onClick={() => void piloter(scenario.valeur, { scenario: scenario.valeur })}
                  title={scenario.aide}
                >
                  {enCours === scenario.valeur ? 'Application…' : scenario.libelle}
                </button>
                <p className="text-[11px] leading-tight text-slate-500">{scenario.aide}</p>
              </div>
            ))}
          </div>
        </fieldset>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="taux-echec" className="etiquette">
              Taux d&apos;échec aléatoire (0 à 100 %)
            </label>
            <input
              id="taux-echec"
              type="number"
              min={0}
              max={100}
              step={5}
              className="champ w-40"
              value={tauxPourcent}
              onChange={(evenement) => setTauxPourcent(evenement.target.value)}
            />
            <p className="aide">
              Chaque transaction échoue au hasard avec cette probabilité, une fois appliquée.
            </p>
          </div>
          <button
            type="button"
            className="btn-primaire"
            disabled={enCours !== null}
            onClick={() => void appliquerTaux()}
          >
            {enCours === 'taux' ? 'Application…' : "Appliquer le taux d'échec"}
          </button>
          <button
            type="button"
            className="btn-neutre"
            disabled={enCours !== null}
            onClick={() => void piloter('aucun', {})}
            title="Retire le scénario imposé et revient au comportement normal de la passerelle"
          >
            Ne plus imposer de scénario
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md bg-slate-50 p-3 text-sm">
          <span className="font-medium text-slate-700">État courant :</span>
          {etat.scenarioImpose ? (
            <BadgeStatut statut={etat.scenarioImpose} />
          ) : (
            <span className="badge bg-slate-200 text-slate-600">Aucun scénario</span>
          )}
          <span className="text-slate-600">{
            etat.scenarioImpose
              ? `scénario « ${libelleStatut(etat.scenarioImpose)} » imposé à la prochaine transaction`
              : 'aucun scénario imposé'
          }</span>
          <span className="text-slate-600">
            · taux d&apos;échec aléatoire : {formaterPourcentage((etat.tauxEchec ?? 0) * 100, 0)}
          </span>
        </div>

        {message ? (
          <p className="mt-3 rounded-md border border-secondaire-200 bg-secondaire-50 p-3 text-sm text-secondaire-800">
            {message}
          </p>
        ) : null}
        {actionErreur ? (
          <p role="alert" className="mt-3 rounded-md border border-accent-300 bg-accent-50 p-3 text-sm text-accent-800">
            {actionErreur}
          </p>
        ) : null}
      </section>

      {/* --- État des intégrations ---------------------------------------------- */}
      <section className="carte p-4">
        <h2 className="titre-section">État des intégrations techniques</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <div className="rounded-md border border-slate-200 p-3">
            <p className="text-xs text-slate-500">Passerelle de paiement active</p>
            <p className="mt-1 font-medium">{libellePasserelle(etat.passerellePaiementActive)}</p>
            <p className="mt-1 text-xs text-slate-500">
              En mode « simulee », les transactions obéissent au panneau ci-dessus sans jamais
              contacter un opérateur mobile réel.
            </p>
          </div>
          <div className="rounded-md border border-slate-200 p-3">
            <p className="text-xs text-slate-500">Passerelles installées</p>
            <ul className="mt-2 flex flex-col gap-2 text-sm">
              {etat.passerellesInstallees.length === 0 ? (
                <li className="text-slate-500">Aucune passerelle déclarée.</li>
              ) : (
                etat.passerellesInstallees.map((passerelle) => (
                  <li key={passerelle.moyen} className="flex items-center justify-between gap-2">
                    <span className="font-medium">{libelleStatut(passerelle.moyen)}</span>
                    <BadgeStatut statut={passerelle.active ? 'ACTIF' : 'ANNULEE'} />
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      </section>

      {/* --- Codes OTP récents (mode démonstration) ------------------------------ */}
      <section className="carte p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="titre-section">Codes OTP récents (mode démonstration)</h2>
          <p className="text-xs text-slate-500">
            En mode démonstration, les codes de vérification sont répétés ici : ils ne le seraient
            jamais en production (seuls les canaux SMS de l&apos;usager les portent).
          </p>
        </div>
        {etat.codesOtpRecents.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Aucun code émis pour l&apos;instant : provoquez une inscription ou une réinitialisation
            de mot de passe depuis l&apos;application mobile, puis revenez.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left font-semibold text-slate-600">
                  <th scope="col" className="px-3 py-2">Téléphone</th>
                  <th scope="col" className="px-3 py-2">Code</th>
                  <th scope="col" className="px-3 py-2">Émis le</th>
                  <th scope="col" className="px-3 py-2">Consommé</th>
                </tr>
              </thead>
              <tbody>
                {etat.codesOtpRecents.map((entree) => (
                  <tr key={`${entree.telephone}-${entree.emisLe}`} className="border-b border-slate-100 last:border-0">
                    <td className="px-3 py-2">{entree.telephone}</td>
                    <td className="px-3 py-2 font-mono tracking-widest">{entree.code}</td>
                    <td className="px-3 py-2">{formaterDateHeure(entree.emisLe)}</td>
                    <td className="px-3 py-2">
                      {entree.consomme ? 'Oui' : <span className="font-medium text-accent-700">Non</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* --- Notifications récentes ----------------------------------------------- */}
      <section className="carte p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="titre-section">Notifications envoyées (20 plus récentes)</h2>
          <button type="button" className="btn-neutre" onClick={() => void charger()} disabled={charge}>
            {charge ? 'Rafraîchissement…' : 'Rafraîchir'}
          </button>
        </div>
        {erreur ? <MessageErreur message={erreur} onReessayer={() => void charger()} /> : null}
        {etat.notificationsRecues.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            Aucune notification encore émise : déclenchez une opération côté mobile (inscription,
            affectation, passage publié) puis rafraîchissez.
          </p>
        ) : (
          <ul className="liste-simple mt-3 text-sm">
            {etat.notificationsRecues.map((notification, index) => (
              <li key={`${notification.destinataire}-${notification.emisLe}-${index}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 p-3">
                <span className="rounded bg-primaire-50 px-2 py-0.5 text-xs font-medium text-primaire-800">
                  {notification.canal}
                </span>
                <span className="font-medium text-slate-700">{notification.destinataire}</span>
                <span className="text-xs text-slate-400">{formaterDateHeure(notification.emisLe)}</span>
                <span className="w-full text-slate-600">{notification.message}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-slate-500">
          {formaterNombre(etat.notificationsRecues.length)} notification(s) affichée(s) — canal et
          contenu tels que transmis par les adaptateurs de notification du serveur.
        </p>
      </section>
    </div>
  );
}
