'use client';

/*
 * Paramètres généraux du service (UC-22) :
 *  - consultation (GET /admin/parametres) ;
 *  - modification (PATCH /admin/parametres) des seuils : rayon de vérification,
 *    délai de confirmation automatique, barème de points, fenêtre horaire des
 *    notifications et paiement après service par défaut.
 * La validation locale reprend le schéma Zod partagé (@ecocollecte/contrats) :
 * les bornes affichées sont exactement celles qu'applique l'API.
 */

import { useCallback, useEffect, useState } from 'react';
import { MiseAJourParametresSchema } from '@ecocollecte/contrats';
import type { ParametresDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import { Chargement, MessageErreur } from '@/composants/EtatEcran';

/** État local du formulaire : copies textuelles pour garder la saisie libre. */
interface FormulaireParametres {
  rayonVerificationMetres: string;
  delaiConfirmationAutomatiqueHeures: string;
  pointsParCollecte: string;
  pointsParEvaluation: string;
  heureDebutNotifications: string;
  heureFinNotifications: string;
  paiementApresServiceParDefaut: boolean;
}

function depuisParametres(parametres: ParametresDTO): FormulaireParametres {
  return {
    rayonVerificationMetres: String(parametres.rayonVerificationMetres),
    delaiConfirmationAutomatiqueHeures: String(parametres.delaiConfirmationAutomatiqueHeures),
    pointsParCollecte: String(parametres.baremePoints.pointsParCollecte),
    pointsParEvaluation: String(parametres.baremePoints.pointsParEvaluation),
    heureDebutNotifications: String(parametres.heureDebutNotifications),
    heureFinNotifications: String(parametres.heureFinNotifications),
    paiementApresServiceParDefaut: parametres.paiementApresServiceParDefaut,
  };
}

export default function PageParametres() {
  const [parametres, setParametres] = useState<ParametresDTO | null>(null);
  const [formulaire, setFormulaire] = useState<FormulaireParametres | null>(null);
  const [charge, setCharge] = useState(true);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actionErreur, setActionErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setCharge(true);
    setErreur(null);
    try {
      const lus = await apiConsole.lireParametres();
      setParametres(lus);
      setFormulaire(depuisParametres(lus));
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : 'Impossible de charger les paramètres pour le moment.',
      );
    } finally {
      setCharge(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  function majChamp(cle: keyof FormulaireParametres, valeur: string | boolean): void {
    setFormulaire((courant) => (courant ? { ...courant, [cle]: valeur } : courant));
  }

  async function enregistrer(evenement: React.FormEvent): Promise<void> {
    evenement.preventDefault();
    if (!formulaire) {
      return;
    }
    setMessage(null);
    setActionErreur(null);

    const rayon = Number(formulaire.rayonVerificationMetres);
    const delai = Number(formulaire.delaiConfirmationAutomatiqueHeures);
    const debut = Number(formulaire.heureDebutNotifications);
    const fin = Number(formulaire.heureFinNotifications);

    /* Contrôles en français avant la validation partagée. */
    if ([rayon, delai, debut, fin].some((valeur) => !Number.isFinite(valeur))) {
      setActionErreur('Renseignez des valeurs numériques entières dans chaque champ.');
      return;
    }
    if (fin <= debut) {
      setActionErreur("L'heure de fin des notifications doit être postérieure à l'heure de début.");
      return;
    }

    const corps = {
      rayonVerificationMetres: rayon,
      delaiConfirmationAutomatiqueHeures: delai,
      baremePoints: {
        pointsParCollecte: Number(formulaire.pointsParCollecte),
        pointsParEvaluation: Number(formulaire.pointsParEvaluation),
      },
      heureDebutNotifications: debut,
      heureFinNotifications: fin,
      paiementApresServiceParDefaut: formulaire.paiementApresServiceParDefaut,
    };
    const valide = MiseAJourParametresSchema.safeParse(corps);
    if (!valide.success) {
      setActionErreur(
        'Certaines valeurs sortent des bornes admises : rayon 20 à 1000 m, délai 1 à 72 h, points 0 à 100, fenêtre 0 h à 24 h.',
      );
      return;
    }

    setEnvoi(true);
    try {
      const modifies = await apiConsole.enregistrerParametres(valide.data);
      setParametres(modifies);
      setFormulaire(depuisParametres(modifies));
      setMessage('Paramètres enregistrés : ils s’appliquent aux prochaines opérations du service.');
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : "L'enregistrement des paramètres a échoué. Réessayez.",
      );
    } finally {
      setEnvoi(false);
    }
  }

  function reinitialiser(): void {
    if (parametres) {
      setFormulaire(depuisParametres(parametres));
      setActionErreur(null);
      setMessage(null);
    }
  }

  if (charge && !parametres) {
    return <Chargement libelle="Chargement des paramètres du service…" />;
  }

  if (erreur && !parametres) {
    return <MessageErreur message={erreur} onReessayer={() => void charger()} />;
  }

  if (!formulaire) {
    return <Chargement libelle="Préparation du formulaire…" />;
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="carte p-4">
        <h2 className="titre-section">Seuils et règles du service</h2>
        <p className="mt-1 text-xs text-slate-500">
          Ces seuils gouvernent la vérification de la position des collecteurs, la confirmation
          automatique des collectes, le barème de fidélité et la fenêtre d&apos;envoi des
          notifications. Toute modification est journalisée (règle n° 16).
        </p>
        <form className="mt-4 grid gap-4 md:grid-cols-2" onSubmit={enregistrer}>
          <div>
            <label htmlFor="rayon" className="etiquette">
              Rayon de vérification de la position (mètres)
            </label>
            <input
              id="rayon"
              type="number"
              min={20}
              max={1000}
              step={10}
              className="champ"
              value={formulaire.rayonVerificationMetres}
              onChange={(evenement) => majChamp('rayonVerificationMetres', evenement.target.value)}
              required
            />
            <p className="aide">Entre 20 et 1000 m : tolérance entre la collecte déclarée et le domicile.</p>
          </div>
          <div>
            <label htmlFor="delai" className="etiquette">
              Délai de confirmation automatique (heures)
            </label>
            <input
              id="delai"
              type="number"
              min={1}
              max={72}
              step={1}
              className="champ"
              value={formulaire.delaiConfirmationAutomatiqueHeures}
              onChange={(evenement) => majChamp('delaiConfirmationAutomatiqueHeures', evenement.target.value)}
              required
            />
            <p className="aide">Entre 1 et 72 h : délai au-delà duquel une collecte laissée sans note est confirmée.</p>
          </div>
          <div>
            <label htmlFor="points-collecte" className="etiquette">
              Points par collecte (barème de fidélité)
            </label>
            <input
              id="points-collecte"
              type="number"
              min={0}
              max={100}
              step={1}
              className="champ"
              value={formulaire.pointsParCollecte}
              onChange={(evenement) => majChamp('pointsParCollecte', evenement.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="points-evaluation" className="etiquette">
              Points par évaluation laissée (barème de fidélité)
            </label>
            <input
              id="points-evaluation"
              type="number"
              min={0}
              max={100}
              step={1}
              className="champ"
              value={formulaire.pointsParEvaluation}
              onChange={(evenement) => majChamp('pointsParEvaluation', evenement.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="heure-debut" className="etiquette">
              Début de la fenêtre de notifications (heure)
            </label>
            <input
              id="heure-debut"
              type="number"
              min={0}
              max={23}
              step={1}
              className="champ"
              value={formulaire.heureDebutNotifications}
              onChange={(evenement) => majChamp('heureDebutNotifications', evenement.target.value)}
              required
            />
            <p className="aide">Aucune notification n&apos;est envoyée avant cette heure (0 à 23).</p>
          </div>
          <div>
            <label htmlFor="heure-fin" className="etiquette">
              Fin de la fenêtre de notifications (heure)
            </label>
            <input
              id="heure-fin"
              type="number"
              min={1}
              max={24}
              step={1}
              className="champ"
              value={formulaire.heureFinNotifications}
              onChange={(evenement) => majChamp('heureFinNotifications', evenement.target.value)}
              required
            />
            <p className="aide">Aucune notification n&apos;est envoyée à partir de cette heure (1 à 24).</p>
          </div>
          <div className="md:col-span-2">
            <label htmlFor="paiement-apres-service" className="flex items-center gap-3 text-sm font-medium text-slate-700">
              <input
                id="paiement-apres-service"
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 accent-primaire-700"
                checked={formulaire.paiementApresServiceParDefaut}
                onChange={(evenement) => majChamp('paiementApresServiceParDefaut', evenement.target.checked)}
              />
              Paiement après service activé par défaut pour les nouvelles demandes
            </label>
            <p className="aide">
              Le ménage peut toujours déroger case par case sur l&apos;application mobile ; ce
              réglage n&apos;en fixe que la valeur initiale.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <button type="submit" className="btn-primaire" disabled={envoi}>
              {envoi ? 'Enregistrement…' : 'Enregistrer les paramètres'}
            </button>
            <button type="button" className="btn-neutre" onClick={reinitialiser} disabled={envoi}>
              Réinitialiser le formulaire
            </button>
          </div>
        </form>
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

      {erreur ? <MessageErreur message={erreur} onReessayer={() => void charger()} /> : null}

      <section className="carte p-4">
        <h2 className="titre-section">Valeurs en vigueur</h2>
        {parametres ? (
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
            <div>
              <dt className="text-xs text-slate-500">Rayon de vérification</dt>
              <dd className="font-medium">{parametres.rayonVerificationMetres} m</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Confirmation automatique</dt>
              <dd className="font-medium">{parametres.delaiConfirmationAutomatiqueHeures} h</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Barème de points</dt>
              <dd className="font-medium">
                {parametres.baremePoints.pointsParCollecte} / {parametres.baremePoints.pointsParEvaluation}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Fenêtre de notifications</dt>
              <dd className="font-medium">
                {parametres.heureDebutNotifications} h – {parametres.heureFinNotifications} h
              </dd>
            </div>
            <div className="col-span-2 md:col-span-4">
              <dt className="text-xs text-slate-500">Paiement après service par défaut</dt>
              <dd className="font-medium">{parametres.paiementApresServiceParDefaut ? 'Activé' : 'Désactivé'}</dd>
            </div>
          </dl>
        ) : null}
      </section>
    </div>
  );
}
