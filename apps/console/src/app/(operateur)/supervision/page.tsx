'use client';

/*
 * Supervision temps réel : carte des demandes en cours (GET /exploitation/carte),
 * positions des collecteurs et affectation manuelle (POST .../affecter).
 * Un bouton « connexion directe » ouvre le WebSocket /temps-reel (canaux
 * « demande:statut » et « collecteur:position ») — facultatif : sans lui,
 * un rafraîchissement manuel suffit.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { CollecteurExploitationDTO, PointSupervisionDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole, lireRacineServeur, lireSession } from '@/lib/client-api';
import { couleurPointCarte, formaterDateHeure, libelleStatut } from '@/lib/format';
import { Carte, type MarqueurCarte } from '@/composants/Carte';
import { BadgeStatut } from '@/composants/BadgeStatut';
import { Tableau, type Colonne } from '@/composants/Tableau';
import { Chargement, EtatVide, MessageErreur } from '@/composants/EtatEcran';

type EtatFlux = 'inactif' | 'connexion' | 'actif' | 'erreur';

interface PositionLive {
  latitude: number;
  longitude: number;
  majLe: string;
}

export default function PageSupervision() {
  const [points, setPoints] = useState<PointSupervisionDTO[]>([]);
  const [collecteurs, setCollecteurs] = useState<CollecteurExploitationDTO[]>([]);
  const [positionsLive, setPositionsLive] = useState<Record<string, PositionLive>>({});
  const [charge, setCharge] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actionErreur, setActionErreur] = useState<string | null>(null);
  const [affectations, setAffectations] = useState<Record<string, string>>({});
  const [etatFlux, setEtatFlux] = useState<EtatFlux>('inactif');
  const [dernierRafraichissement, setDernierRafraichissement] = useState<string | null>(null);
  const socket = useRef<Socket | null>(null);

  const charger = useCallback(async () => {
    setErreur(null);
    try {
      const [carte, listeCollecteurs] = await Promise.all([
        apiConsole.carteSupervision(),
        apiConsole.listerCollecteurs(),
      ]);
      setPoints(carte);
      setCollecteurs(listeCollecteurs);
      setDernierRafraichissement(new Date().toISOString());
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : 'Impossible de charger la supervision pour le moment.',
      );
    } finally {
      setCharge(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  /* Fermeture propre du flux temps réel au démontage. */
  useEffect(() => {
    return () => {
      socket.current?.disconnect();
      socket.current = null;
    };
  }, []);

  async function affecter(demandeId: string): Promise<void> {
    const collecteurId = affectations[demandeId];
    if (!collecteurId) {
      setActionErreur('Choisissez d’abord un collecteur dans la liste pour cette demande.');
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
        cause instanceof ErreurConsole
          ? cause.message
          : "L'affectation a échoué pour le moment. Réessayez.",
      );
    }
  }

  async function connecterFlux(): Promise<void> {
    if (socket.current) {
      socket.current.disconnect();
      socket.current = null;
      setEtatFlux('inactif');
      return;
    }
    setEtatFlux('connexion');
    try {
      const { io } = await import('socket.io-client');
      const session = lireSession();
      const instance = io(`${lireRacineServeur()}/temps-reel`, {
        auth: { jeton: session?.jeton ?? '' },
        transports: ['websocket', 'polling'],
      });
      socket.current = instance;
      instance.on('connect', () => {
        instance.emit('supervision:rejoindre');
        setEtatFlux('actif');
      });
      instance.on('disconnect', () => {
        setEtatFlux('inactif');
      });
      instance.on('connect_error', () => {
        setEtatFlux('erreur');
      });
      instance.on('demande:statut', () => {
        void charger();
      });
      instance.on('collecteur:position', (charge: unknown) => {
        const chargeur = charge as { collecteurId?: string; latitude?: number; longitude?: number; horodatage?: string };
        if (
          typeof chargeur?.collecteurId === 'string' &&
          typeof chargeur?.latitude === 'number' &&
          typeof chargeur?.longitude === 'number'
        ) {
          setPositionsLive((anciennes) => ({
            ...anciennes,
            [chargeur.collecteurId as string]: {
              latitude: chargeur.latitude as number,
              longitude: chargeur.longitude as number,
              majLe: chargeur.horodatage ?? new Date().toISOString(),
            },
          }));
        }
      });
    } catch {
      setEtatFlux('erreur');
    }
  }

  const marqueurs: MarqueurCarte[] = [
    ...points.map((point) => ({
      id: point.demandeId,
      latitude: point.position.latitude,
      longitude: point.position.longitude,
      couleur: couleurPointCarte(point.statut),
      libelle: `${point.quartierNom || 'Quartier inconnu'} — ${libelleStatut(point.statut)}\n${point.demandeId}`,
    })),
    ...Object.entries(positionsLive).map(([collecteurId, position]) => ({
      id: `collecteur-${collecteurId}`,
      latitude: position.latitude,
      longitude: position.longitude,
      couleur: '#2E7D32',
      libelle: `Collecteur ${collecteurId} (position ${formaterDateHeure(position.majLe)})`,
    })),
  ];

  const colonnes: Colonne<PointSupervisionDTO>[] = [
    { cle: 'demandeId', libelle: 'Demande', triable: true },
    { cle: 'quartierNom', libelle: 'Quartier', rendu: (point) => point.quartierNom || '—' },
    { cle: 'statut', libelle: 'Statut', rendu: (point) => <BadgeStatut statut={point.statut} /> },
    {
      cle: 'collecteurId',
      libelle: 'Collecteur',
      rendu: (point) => point.collecteurId ?? 'Non affecté',
    },
    { cle: 'majLe', libelle: 'Mise à jour', rendu: (point) => formaterDateHeure(point.majLe), triable: true },
    {
      cle: 'actions',
      libelle: 'Affectation manuelle',
      triable: false,
      rendu: (point) => {
        const affectable = !point.collecteurId && point.statut === 'EN_ATTENTE';
        if (!affectable) {
          return <span className="text-xs text-slate-400">Non applicable</span>;
        }
        return (
          <span className="flex items-center gap-2">
            <select
              className="champ w-44"
              value={affectations[point.demandeId] ?? ''}
              onChange={(evenement) =>
                setAffectations((anciennes) => ({
                  ...anciennes,
                  [point.demandeId]: evenement.target.value,
                }))
              }
              aria-label={`Collecteur pour la demande ${point.demandeId}`}
            >
              <option value="">Choisir un collecteur…</option>
              {collecteurs.map((collecteur) => (
                <option key={collecteur.id} value={collecteur.id}>
                  {collecteur.nom} {collecteur.disponible ? '' : '(indisponible)'}
                </option>
              ))}
            </select>
            <button type="button" className="btn-primaire" onClick={() => void affecter(point.demandeId)}>
              Affecter
            </button>
          </span>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="carte flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span
            className={`badge ${
              etatFlux === 'actif'
                ? 'bg-secondaire-100 text-secondaire-800'
                : etatFlux === 'erreur'
                  ? 'bg-red-100 text-red-700'
                  : 'bg-slate-100 text-slate-600'
            }`}
          >
            {etatFlux === 'actif'
              ? 'Flux temps réel connecté'
              : etatFlux === 'connexion'
                ? 'Connexion du flux…'
                : etatFlux === 'erreur'
                  ? 'Flux temps réel indisponible'
                  : 'Flux temps réel inactif'}
          </span>
          <span className="text-slate-500">
            {points.length} demande(s) en cours suivie(s)
            {dernierRafraichissement ? ` — dernier rafraîchissement ${formaterDateHeure(dernierRafraichissement)}` : ''}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-neutre" onClick={() => void charger()}>
            Rafraîchir
          </button>
          <button type="button" className="btn-primaire" onClick={() => void connecterFlux()}>
            {socket.current || etatFlux === 'connexion' ? 'Couper la connexion directe' : 'Connexion directe'}
          </button>
        </div>
      </div>

      {charge ? <Chargement libelle="Chargement de la carte de supervision…" /> : null}
      {erreur ? <MessageErreur message={erreur} onReessayer={() => void charger()} /> : null}
      {actionErreur ? (
        <p role="alert" className="rounded-md border border-accent-300 bg-accent-50 p-3 text-sm text-accent-800">
          {actionErreur}
        </p>
      ) : null}

      {!charge && !erreur ? (
        <>
          <Carte marqueurs={marqueurs} className="h-[420px]" />
          <p className="text-xs text-slate-500">
            Ambre : demande en attente — bleu clair : affectée — bleu : en cours — vert : position
            d&apos;un collecteur en mission (flux direct).
          </p>
          {points.length > 0 ? (
            <Tableau
              colonnes={colonnes}
              lignes={points}
              cleLigne={(point) => point.demandeId}
              messageVide="Aucune demande en cours à superviser."
            />
          ) : (
            <EtatVide message="Aucune demande en attente, affectée ou en cours : la carte et le tableau se rempliront avec les prochaines demandes." />
          )}
        </>
      ) : null}
    </div>
  );
}
