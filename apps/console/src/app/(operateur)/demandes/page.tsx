'use client';

/*
 * File des demandes (GET /exploitation/demandes) avec filtrage par statut et
 * affectation manuelle (POST /exploitation/demandes/:id/affecter).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CollecteurExploitationDTO, DemandeDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import { formaterDateHeure, formaterFcfa, formaterNombre, libelleStatut } from '@/lib/format';
import { BadgeStatut } from '@/composants/BadgeStatut';
import { Tableau, type Colonne } from '@/composants/Tableau';
import { Chargement, EtatVide, MessageErreur } from '@/composants/EtatEcran';

const STATUTS = [
  'EN_ATTENTE',
  'AFFECTEE',
  'EN_COURS',
  'REALISEE',
  'CONFIRMEE',
  'ANNULEE',
  'NON_HONOREE',
] as const;

export default function PageDemandes() {
  const [demandes, setDemandes] = useState<DemandeDTO[]>([]);
  const [collecteurs, setCollecteurs] = useState<CollecteurExploitationDTO[]>([]);
  const [filtreStatut, setFiltreStatut] = useState<string>('');
  const [charge, setCharge] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actionErreur, setActionErreur] = useState<string | null>(null);
  const [affectations, setAffectations] = useState<Record<string, string>>({});

  const charger = useCallback(async () => {
    setCharge(true);
    setErreur(null);
    try {
      const [liste, listeCollecteurs] = await Promise.all([
        apiConsole.listerDemandes(filtreStatut || undefined),
        apiConsole.listerCollecteurs(),
      ]);
      setDemandes(liste);
      setCollecteurs(listeCollecteurs);
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole ? cause.message : 'Impossible de charger les demandes pour le moment.',
      );
    } finally {
      setCharge(false);
    }
  }, [filtreStatut]);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function affecter(demandeId: string): Promise<void> {
    const collecteurId = affectations[demandeId];
    if (!collecteurId) {
      setActionErreur('Choisissez d’abord un collecteur pour cette demande.');
      return;
    }
    setActionErreur(null);
    try {
      await apiConsole.affecterDemande(demandeId, collecteurId);
      setAffectations((anciennes) => {
        const copie = { ...anciennes };
        delete copie[demandeId];
        return copie;
      });
      await charger();
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole ? cause.message : "L'affectation a échoué. Réessayez.",
      );
    }
  }

  const lignes = useMemo(
    () => (filtreStatut ? demandes.filter((demande) => demande.statut === filtreStatut) : demandes),
    [demandes, filtreStatut],
  );

  const colonnes: Colonne<DemandeDTO>[] = [
    { cle: 'id', libelle: 'Demande', triable: true },
    { cle: 'quartierNom', libelle: 'Quartier', rendu: (d) => d.quartierNom || '—', triable: true },
    { cle: 'type', libelle: 'Type', rendu: (d) => libelleStatut(d.type), triable: true },
    { cle: 'statut', libelle: 'Statut', rendu: (d) => <BadgeStatut statut={d.statut} />, triable: true },
    {
      cle: 'creneau',
      libelle: 'Créneau',
      rendu: (d) => `${formaterDateHeure(d.creneau.debut)} → ${formaterDateHeure(d.creneau.fin)}`,
      triable: false,
    },
    {
      cle: 'quantiteEstimee',
      libelle: 'Quantité',
      alignement: 'droite',
      rendu: (d) => formaterNombre(d.quantiteEstimee),
      triable: true,
    },
    {
      cle: 'montant',
      libelle: 'Montant',
      alignement: 'droite',
      rendu: (d) => formaterFcfa(d.montant),
      triable: true,
    },
    {
      cle: 'collecteurNom',
      libelle: 'Collecteur',
      rendu: (d) => d.collecteurNom ?? d.collecteurId ?? '—',
      triable: true,
    },
    { cle: 'creeLe', libelle: 'Créée le', rendu: (d) => formaterDateHeure(d.creeLe), triable: true },
    {
      cle: 'actions',
      libelle: 'Affectation manuelle',
      triable: false,
      rendu: (demande) => {
        const affectable = !demande.collecteurId && demande.statut === 'EN_ATTENTE';
        if (!affectable) {
          return <span className="text-xs text-slate-400">Déjà suivie</span>;
        }
        return (
          <span className="flex items-center gap-2">
            <select
              className="champ w-44"
              value={affectations[demande.id] ?? ''}
              onChange={(evenement) =>
                setAffectations((anciennes) => ({ ...anciennes, [demande.id]: evenement.target.value }))
              }
              aria-label={`Collecteur pour la demande ${demande.id}`}
            >
              <option value="">Choisir un collecteur…</option>
              {collecteurs.map((collecteur) => (
                <option key={collecteur.id} value={collecteur.id}>
                  {collecteur.nom} {collecteur.disponible ? '' : '(indisponible)'}
                </option>
              ))}
            </select>
            <button type="button" className="btn-primaire" onClick={() => void affecter(demande.id)}>
              Affecter
            </button>
          </span>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="carte flex flex-wrap items-end justify-between gap-4 p-4">
        <div>
          <label htmlFor="filtre-statut" className="etiquette">
            Filtrer par statut
          </label>
          <select
            id="filtre-statut"
            className="champ w-56"
            value={filtreStatut}
            onChange={(evenement) => setFiltreStatut(evenement.target.value)}
          >
            <option value="">Tous les statuts</option>
            {STATUTS.map((statut) => (
              <option key={statut} value={statut}>
                {libelleStatut(statut)}
              </option>
            ))}
          </select>
        </div>
        <p className="text-sm text-slate-500">
          {formaterNombre(lignes.length)} demande(s) affichée(s) sur {formaterNombre(demandes.length)}.
        </p>
      </div>

      {actionErreur ? (
        <p role="alert" className="rounded-md border border-accent-300 bg-accent-50 p-3 text-sm text-accent-800">
          {actionErreur}
        </p>
      ) : null}

      {charge && demandes.length === 0 ? <Chargement libelle="Chargement de la file des demandes…" /> : null}
      {erreur ? <MessageErreur message={erreur} onReessayer={() => void charger()} /> : null}
      {!charge && !erreur ? (
        lignes.length > 0 ? (
          <Tableau
            colonnes={colonnes}
            lignes={lignes}
            cleLigne={(demande) => demande.id}
            messageVide="Aucune demande ne correspond à ce filtre."
          />
        ) : (
          <EtatVide message="Aucune demande enregistrée pour l'instant : les demandes créées depuis l'application mobile apparaîtront ici." />
        )
      ) : null}
    </div>
  );
}
