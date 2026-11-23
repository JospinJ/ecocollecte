'use client';

/*
 * Sauvegardes (UC-24) : consultation de l'historique (GET /admin/sauvegardes)
 * et lancement d'une nouvelle sauvegarde (POST /admin/sauvegardes), action
 * sensible journalisée côté serveur (règle n° 16).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SauvegardeDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import { formaterDateHeure, formaterNombre } from '@/lib/format';
import { BadgeStatut } from '@/composants/BadgeStatut';
import { Tableau, type Colonne } from '@/composants/Tableau';
import { ExportCsv } from '@/composants/ExportCsv';
import { Chargement, EtatVide, MessageErreur } from '@/composants/EtatEcran';

const COLONNES_CSV = [
  { cle: 'id', libelle: 'Identifiant' },
  { cle: 'emisLe', libelle: 'Émise le' },
  { cle: 'tailleMo', libelle: 'Taille (Mo)' },
  { cle: 'statut', libelle: 'Statut' },
];

export default function PageSauvegardes() {
  const [sauvegardes, setSauvegardes] = useState<SauvegardeDTO[]>([]);
  const [charge, setCharge] = useState(true);
  const [lancement, setLancement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actionErreur, setActionErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setCharge(true);
    setErreur(null);
    try {
      setSauvegardes(await apiConsole.listerSauvegardes());
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : 'Impossible de charger les sauvegardes pour le moment.',
      );
    } finally {
      setCharge(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function lancer(): Promise<void> {
    if (
      !window.confirm(
        'Lancer une sauvegarde maintenant ? Les données sont figées le temps de l’opération.',
      )
    ) {
      return;
    }
    setActionErreur(null);
    setMessage(null);
    setLancement(true);
    try {
      const resultat = await apiConsole.lancerSauvegarde();
      setMessage(
        `Sauvegarde lancée (identifiant ${resultat.id}, statut ${resultat.statut}, ${String(
          resultat.tailleMo,
        ).replace('.', ',')} Mo).`,
      );
      await charger();
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : 'Le lancement de la sauvegarde a échoué. Réessayez.',
      );
    } finally {
      setLancement(false);
    }
  }

  const colonnes: Colonne<SauvegardeDTO>[] = useMemo(
    () => [
      { cle: 'id', libelle: 'Identifiant', triable: true },
      {
        cle: 'emisLe',
        libelle: 'Émise le',
        rendu: (sauvegarde) => formaterDateHeure(sauvegarde.emisLe),
        triable: true,
        valeur: (sauvegarde) => sauvegarde.emisLe,
      },
      {
        cle: 'tailleMo',
        libelle: 'Taille',
        alignement: 'droite',
        rendu: (sauvegarde) => `${String(sauvegarde.tailleMo).replace('.', ',')} Mo`,
        triable: true,
        valeur: (sauvegarde) => sauvegarde.tailleMo,
      },
      {
        cle: 'statut',
        libelle: 'Statut',
        rendu: (sauvegarde) => <BadgeStatut statut={sauvegarde.statut} />,
        triable: true,
      },
    ],
    [],
  );

  const lignesCsv = useMemo(
    () =>
      sauvegardes.map((sauvegarde) => ({
        id: sauvegarde.id,
        emisLe: formaterDateHeure(sauvegarde.emisLe),
        tailleMo: sauvegarde.tailleMo,
        statut: sauvegarde.statut,
      })),
    [sauvegardes],
  );

  const derniere = sauvegardes.length > 0 ? sauvegardes[0] : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="carte flex flex-wrap items-end justify-between gap-4 p-4">
        <div>
          <h2 className="titre-section">Sauvegardes de la base</h2>
          <p className="mt-1 text-xs text-slate-500">
            {derniere
              ? `Dernière sauvegarde : ${formaterDateHeure(derniere.emisLe)} — ${String(
                  derniere.tailleMo,
                ).replace('.', ',')} Mo.`
              : 'Aucune sauvegarde enregistrée pour le moment.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Le lancement est une action sensible : il est journalisé dans l&apos;audit (page
            « Journaux »).
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <ExportCsv
            nomFichier="ecocollecte-sauvegardes"
            colonnes={COLONNES_CSV}
            lignes={lignesCsv}
            libelleBouton="Exporter l'historique en CSV"
          />
          <button type="button" className="btn-primaire" disabled={lancement} onClick={() => void lancer()}>
            {lancement ? 'Lancement…' : 'Lancer une sauvegarde'}
          </button>
          <button type="button" className="btn-neutre" onClick={() => void charger()} disabled={charge}>
            {charge ? 'Rafraîchissement…' : 'Rafraîchir'}
          </button>
        </div>
      </div>

      {message ? (
        <p className="rounded-md border border-secondaire-200 bg-secondaire-50 p-3 text-sm text-secondaire-800">
          {message}
        </p>
      ) : null}
      {actionErreur ? (
        <p role="alert" className="rounded-md border border-accent-300 bg-accent-50 p-3 text-sm text-accent-800">
          {actionErreur}
        </p>
      ) : null}
      {erreur ? <MessageErreur message={erreur} onReessayer={() => void charger()} /> : null}

      {charge && sauvegardes.length === 0 ? <Chargement libelle="Chargement des sauvegardes…" /> : null}

      {!charge && !erreur ? (
        sauvegardes.length > 0 ? (
          <>
            <Tableau
              colonnes={colonnes}
              lignes={sauvegardes}
              cleLigne={(sauvegarde) => sauvegarde.id}
              messageVide="Aucune sauvegarde enregistrée."
            />
            <p className="text-xs text-slate-500">
              {formaterNombre(sauvegardes.length)} sauvegarde(s) — cliquez sur les en-têtes pour
              trier, par exemple par date ou par statut.
            </p>
          </>
        ) : (
          <EtatVide message="Aucune sauvegarde enregistrée : lancez la première avec le bouton « Lancer une sauvegarde »." />
        )
      ) : null}
    </div>
  );
}
