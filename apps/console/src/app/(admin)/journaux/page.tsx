'use client';

/*
 * Journaux d'audit (UC-24, GET /admin/journaux) : toute opération sensible est
 * tracée (règle n° 16) — créations de comptes et d'habilitations, quartiers,
 * grilles tarifaires, paramètres, sauvegardes. Filtre par action + export CSV
 * côté client pour archivage ou contrôle externe.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { EntreeJournalDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import { formaterDateHeure, formaterNombre } from '@/lib/format';
import { Tableau, type Colonne } from '@/composants/Tableau';
import { ExportCsv } from '@/composants/ExportCsv';
import { Chargement, EtatVide, MessageErreur } from '@/composants/EtatEcran';

const COLONNES_CSV = [
  { cle: 'horodatage', libelle: 'Horodatage' },
  { cle: 'acteurNom', libelle: 'Acteur' },
  { cle: 'action', libelle: 'Action' },
  { cle: 'cible', libelle: 'Cible' },
  { cle: 'valeurAvant', libelle: 'Valeur avant' },
  { cle: 'valeurApres', libelle: 'Valeur après' },
];

export default function PageJournaux() {
  const [entrees, setEntrees] = useState<EntreeJournalDTO[]>([]);
  const [filtreAction, setFiltreAction] = useState('');
  const [charge, setCharge] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setCharge(true);
    setErreur(null);
    try {
      setEntrees(await apiConsole.journaux(filtreAction || undefined));
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : 'Impossible de charger les journaux pour le moment.',
      );
    } finally {
      setCharge(false);
    }
  }, [filtreAction]);

  useEffect(() => {
    void charger();
  }, [charger]);

  /* Actions rencontrées : propose un filtre guidé sans connaissance a priori. */
  const actionsConnues = useMemo(() => {
    const ensemble = new Set(entrees.map((entree) => entree.action));
    return Array.from(ensemble).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [entrees]);

  const colonnes: Colonne<EntreeJournalDTO>[] = useMemo(
    () => [
      {
        cle: 'horodatage',
        libelle: 'Horodatage',
        rendu: (entree) => formaterDateHeure(entree.horodatage),
        triable: true,
        valeur: (entree) => entree.horodatage,
      },
      { cle: 'acteurNom', libelle: 'Acteur', rendu: (entree) => entree.acteurNom || entree.acteurId, triable: true },
      { cle: 'action', libelle: 'Action', triable: true },
      { cle: 'cible', libelle: 'Cible', triable: true },
      {
        cle: 'valeurAvant',
        libelle: 'Valeur avant',
        rendu: (entree) => entree.valeurAvant ?? '—',
        triable: false,
      },
      {
        cle: 'valeurApres',
        libelle: 'Valeur après',
        rendu: (entree) => entree.valeurApres ?? '—',
        triable: false,
      },
    ],
    [],
  );

  const lignesCsv = useMemo(
    () =>
      entrees.map((entree) => ({
        horodatage: formaterDateHeure(entree.horodatage),
        acteurNom: entree.acteurNom,
        action: entree.action,
        cible: entree.cible,
        valeurAvant: entree.valeurAvant ?? '',
        valeurApres: entree.valeurApres ?? '',
      })),
    [entrees],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="carte flex flex-wrap items-end justify-between gap-4 p-4">
        <div>
          <label htmlFor="filtre-action" className="etiquette">
            Filtrer par action
          </label>
          <select
            id="filtre-action"
            className="champ w-64"
            value={filtreAction}
            onChange={(evenement) => setFiltreAction(evenement.target.value)}
          >
            <option value="">Toutes les actions</option>
            {actionsConnues.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
          <p className="aide">
            La liste est reconstituée depuis les entrées consultées ; la saisie vide recharge tout
            l&apos;audit.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <p className="text-sm text-slate-500">
            {formaterNombre(entrees.length)} entrée(s) d&apos;audit.
          </p>
          <ExportCsv
            nomFichier="ecocollecte-journaux-audit"
            colonnes={COLONNES_CSV}
            lignes={lignesCsv}
            libelleBouton="Exporter le journal en CSV"
          />
          <button type="button" className="btn-neutre" onClick={() => void charger()} disabled={charge}>
            {charge ? 'Rafraîchissement…' : 'Rafraîchir'}
          </button>
        </div>
      </div>

      {erreur ? <MessageErreur message={erreur} onReessayer={() => void charger()} /> : null}

      {charge && entrees.length === 0 ? <Chargement libelle="Chargement des journaux…" /> : null}

      {!charge && !erreur ? (
        entrees.length > 0 ? (
          <Tableau
            colonnes={colonnes}
            lignes={entrees}
            cleLigne={(entree) => entree.id}
            messageVide="Aucune entrée d'audit pour ce filtre."
          />
        ) : (
          <EtatVide message="Aucune entrée d'audit pour l'instant : les opérations sensibles (comptes, quartiers, tarifs, paramètres, sauvegardes) apparaîtront ici." />
        )
      ) : null}
    </div>
  );
}
