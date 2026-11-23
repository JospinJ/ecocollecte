'use client';

/*
 * Gestion des collecteurs (GET /exploitation/collecteurs) : disponibilité,
 * capacité, note, missions du jour ; suspension et réactivation
 * (POST /exploitation/collecteurs/:id/suspendre|reactiver).
 */

import { useCallback, useEffect, useState } from 'react';
import type { CollecteurExploitationDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import { formaterNombre } from '@/lib/format';
import { Tableau, type Colonne } from '@/composants/Tableau';
import { Chargement, EtatVide, MessageErreur } from '@/composants/EtatEcran';

export default function PageCollecteurs() {
  const [collecteurs, setCollecteurs] = useState<CollecteurExploitationDTO[]>([]);
  const [charge, setCharge] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actionErreur, setActionErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setCharge(true);
    setErreur(null);
    try {
      setCollecteurs(await apiConsole.listerCollecteurs());
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole ? cause.message : 'Impossible de charger les collecteurs pour le moment.',
      );
    } finally {
      setCharge(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function suspendre(collecteur: CollecteurExploitationDTO): Promise<void> {
    if (!window.confirm(`Suspendre le collecteur ${collecteur.nom} ? Il ne recevra plus de missions.`)) {
      return;
    }
    await appliquer(collecteur, () => apiConsole.suspendreCollecteur(collecteur.id));
  }

  async function reactiver(collecteur: CollecteurExploitationDTO): Promise<void> {
    if (!window.confirm(`Réactiver le collecteur ${collecteur.nom} ?`)) {
      return;
    }
    await appliquer(collecteur, () => apiConsole.reactiverCollecteur(collecteur.id));
  }

  async function appliquer(
    collecteur: CollecteurExploitationDTO,
    action: () => Promise<unknown>,
  ): Promise<void> {
    setActionErreur(null);
    setEnCours(collecteur.id);
    try {
      await action();
      await charger();
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole ? cause.message : "L'opération a échoué. Réessayez.",
      );
    } finally {
      setEnCours(null);
    }
  }

  const colonnes: Colonne<CollecteurExploitationDTO>[] = [
    { cle: 'nom', libelle: 'Collecteur', triable: true },
    { cle: 'telephone', libelle: 'Téléphone', triable: true },
    {
      cle: 'disponible',
      libelle: 'Disponibilité',
      rendu: (c) =>
        c.disponible ? (
          <span className="badge bg-secondaire-100 text-secondaire-800">Disponible</span>
        ) : (
          <span className="badge bg-red-100 text-red-700">Indisponible</span>
        ),
      triable: true,
      valeur: (c) => (c.disponible ? 1 : 0),
    },
    {
      cle: 'capaciteJour',
      libelle: 'Capacité / jour',
      alignement: 'droite',
      rendu: (c) => formaterNombre(c.capaciteJour),
      triable: true,
    },
    {
      cle: 'noteMoyenne',
      libelle: 'Note moyenne',
      alignement: 'droite',
      rendu: (c) => `${c.noteMoyenne.toFixed(1).replace('.', ',')} / 5`,
      triable: true,
    },
    {
      cle: 'missionsDuJour',
      libelle: 'Missions du jour',
      alignement: 'droite',
      rendu: (c) => formaterNombre(c.missionsDuJour),
      triable: true,
    },
    { cle: 'quartierId', libelle: 'Quartier', triable: true },
    {
      cle: 'actions',
      libelle: 'Actions',
      triable: false,
      rendu: (c) => (
        <span className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-danger"
            disabled={enCours === c.id || !c.disponible}
            onClick={() => void suspendre(c)}
          >
            Suspendre
          </button>
          <button
            type="button"
            className="btn-secondaire"
            disabled={enCours === c.id || c.disponible}
            onClick={() => void reactiver(c)}
          >
            Réactiver
          </button>
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      {actionErreur ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {actionErreur}
        </p>
      ) : null}
      {charge && collecteurs.length === 0 ? <Chargement libelle="Chargement des collecteurs…" /> : null}
      {erreur ? <MessageErreur message={erreur} onReessayer={() => void charger()} /> : null}
      {!charge && !erreur ? (
        collecteurs.length > 0 ? (
          <Tableau
            colonnes={colonnes}
            lignes={collecteurs}
            cleLigne={(c) => c.id}
            messageVide="Aucun collecteur enregistré."
          />
        ) : (
          <EtatVide message="Aucun collecteur enregistré pour l'instant : les comptes collecteurs créés par l'administrateur apparaîtront ici." />
        )
      ) : null}
    </div>
  );
}
