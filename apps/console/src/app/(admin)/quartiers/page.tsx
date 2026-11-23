'use client';

/*
 * Gestion des quartiers (UC-22) :
 *  - liste (GET /admin/quartiers) avec ouverture / fermeture du service
 *    (POST /admin/quartiers/:id/ouvrir) ;
 *  - création d'un quartier avec TRACÉ DES LIMITES SUR LA CARTE : chaque clic
 *    ajoute un sommet, la « fermeture du polygone » boucle l'anneau GeoJSON
 *    (POST /admin/quartiers { nom, limites }).
 * Les limites tracées sont approximatives et ajustables plus tard sur le
 * terrain (cf. cahier des charges, jeu de données de démonstration).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CreationQuartierSchema, PolygoneSchema } from '@ecocollecte/contrats';
import type { QuartierDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import { formaterNombre } from '@/lib/format';
import { Carte, type PolygoneCarte } from '@/composants/Carte';
import { BadgeStatut } from '@/composants/BadgeStatut';
import { Tableau, type Colonne } from '@/composants/Tableau';
import { Chargement, EtatVide, MessageErreur } from '@/composants/EtatEcran';

const COULEUR_OUVERT = '#2E7D32';
const COULEUR_FERME = '#64748B';

export default function PageQuartiers() {
  const [quartiers, setQuartiers] = useState<QuartierDTO[]>([]);
  const [charge, setCharge] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actionErreur, setActionErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  /* Tracé des limites du nouveau quartier. */
  const [nom, setNom] = useState('');
  const [modeTrace, setModeTrace] = useState(false);
  const [sommets, setSommets] = useState<[number, number][]>([]);
  const [ferme, setFerme] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    setCharge(true);
    setErreur(null);
    try {
      setQuartiers(await apiConsole.listerQuartiers());
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole ? cause.message : 'Impossible de charger les quartiers pour le moment.',
      );
    } finally {
      setCharge(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  const polygones: PolygoneCarte[] = useMemo(
    () =>
      quartiers.map((quartier) => ({
        id: quartier.id,
        anneau: (quartier.limites.coordinates[0] ?? []).map((somet) => [somet[0], somet[1]]),
        couleurTrait: quartier.ouvertAuService ? COULEUR_OUVERT : COULEUR_FERME,
        couleurFond: quartier.ouvertAuService ? COULEUR_OUVERT : COULEUR_FERME,
        opaciteFond: quartier.ouvertAuService ? 0.12 : 0.07,
      })),
    [quartiers],
  );

  function ajouterSommet(position: { longitude: number; latitude: number }): void {
    if (!modeTrace || ferme) {
      return;
    }
    setSommets((anciens) => [...anciens, [position.longitude, position.latitude]]);
  }

  function fermerPolygone(): void {
    if (sommets.length < 3) {
      setActionErreur('Il faut au moins trois sommets pour fermer un polygone de quartier.');
      return;
    }
    setActionErreur(null);
    setFerme(true);
    setModeTrace(false);
  }

  function annulerTrace(): void {
    setSommets([]);
    setFerme(false);
    setModeTrace(false);
    setActionErreur(null);
  }

  async function creer(evenement: React.FormEvent): Promise<void> {
    evenement.preventDefault();
    setActionErreur(null);
    setMessage(null);
    if (sommets.length < 3) {
      setActionErreur('Tracez les limites du quartier sur la carte (trois sommets minimum) puis fermez le polygone.');
      return;
    }
    const anneauFerme: [number, number][] =
      sommets[0][0] === sommets[sommets.length - 1][0] && sommets[0][1] === sommets[sommets.length - 1][1]
        ? sommets
        : [...sommets, sommets[0]];
    const corps = {
      nom,
      limites: { type: 'Polygon' as const, coordinates: [anneauFerme] },
    };
    if (!PolygoneSchema.safeParse(corps.limites).success) {
      setActionErreur('Le polygone tracé est invalide : vérifiez les sommets.');
      return;
    }
    const valide = CreationQuartierSchema.safeParse(corps);
    if (!valide.success) {
      setActionErreur('Renseignez un nom de quartier (2 caractères minimum) et tracez ses limites.');
      return;
    }
    setEnvoi(true);
    try {
      const quartier = await apiConsole.creerQuartier(valide.data);
      setMessage(
        `Quartier « ${quartier.nom} » créé (identifiant ${quartier.id}). Ouvrez-le au service quand il est prêt.`,
      );
      annulerTrace();
      setNom('');
      await charger();
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole ? cause.message : 'La création du quartier a échoué. Réessayez.',
      );
    } finally {
      setEnvoi(false);
    }
  }

  async function basculerService(quartier: QuartierDTO): Promise<void> {
    const ouvrir = !quartier.ouvertAuService;
    if (
      !window.confirm(
        ouvrir
          ? `Ouvrir « ${quartier.nom} » au service ? Les ménages pourront y demander des collectes.`
          : `Fermer « ${quartier.nom} » ? Les nouvelles demandes y seront refusées (QUARTIER_NON_DESSERVI).`,
      )
    ) {
      return;
    }
    setActionErreur(null);
    try {
      await apiConsole.ouvrirQuartier(quartier.id, { ouvertAuService: ouvrir });
      setMessage(
        ouvrir
          ? `Quartier « ${quartier.nom} » ouvert au service.`
          : `Quartier « ${quartier.nom} » fermé au service.`,
      );
      await charger();
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole ? cause.message : "Le changement d'état a échoué. Réessayez.",
      );
    }
  }

  const colonnes: Colonne<QuartierDTO>[] = [
    { cle: 'nom', libelle: 'Quartier', triable: true },
    {
      cle: 'ouvertAuService',
      libelle: 'Service',
      rendu: (quartier) => (
        <BadgeStatut statut={quartier.ouvertAuService ? 'ACTIF' : 'ANNULEE'} />
      ),
      triable: true,
      valeur: (quartier) => (quartier.ouvertAuService ? 1 : 0),
    },
    {
      cle: 'sommets',
      libelle: 'Sommets des limites',
      alignement: 'droite',
      rendu: (quartier) => formaterNombre(quartier.limites.coordinates[0]?.length ?? 0),
      triable: true,
      valeur: (quartier) => quartier.limites.coordinates[0]?.length ?? 0,
    },
    { cle: 'id', libelle: 'Identifiant', triable: true },
    {
      cle: 'actions',
      libelle: 'Actions',
      triable: false,
      rendu: (quartier) => (
        <button
          type="button"
          className={quartier.ouvertAuService ? 'btn-danger' : 'btn-secondaire'}
          onClick={() => void basculerService(quartier)}
        >
          {quartier.ouvertAuService ? 'Fermer le service' : 'Ouvrir au service'}
        </button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <section className="carte p-4">
        <h2 className="titre-section">Créer un quartier avec tracé des limites</h2>
        <p className="mt-1 text-xs text-slate-500">
          Cliquez sur la carte pour ajouter des sommets (curseur en croix), puis fermez le polygone :
          l&apos;anneau GeoJSON est envoyé tel quel. Les limites restent ajustables plus tard sur le terrain.
        </p>
        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
          <div>
            <Carte
              polygones={polygones}
              sommetsTrace={sommets}
              modeTrace={modeTrace}
              surClic={ajouterSommet}
              className="h-[420px]"
            />
            {sommets.length > 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                {formaterNombre(sommets.length)} sommet(s) posé(s) — tracé {ferme ? 'fermé' : 'en cours'}.
              </p>
            ) : null}
          </div>
          <form className="flex flex-col gap-3" onSubmit={creer}>
            <div>
              <label htmlFor="nom-quartier" className="etiquette">
                Nom du quartier
              </label>
              <input
                id="nom-quartier"
                className="champ"
                placeholder="ex. Melen"
                value={nom}
                onChange={(evenement) => setNom(evenement.target.value)}
                required
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={modeTrace ? 'btn-avertissement' : 'btn-neutre'}
                onClick={() => {
                  setModeTrace((courant) => !courant);
                  setFerme(false);
                }}
                disabled={ferme}
              >
                {modeTrace ? 'Pause du tracé' : 'Tracer les limites'}
              </button>
              <button
                type="button"
                className="btn-neutre"
                disabled={sommets.length === 0 || ferme}
                onClick={() => setSommets((anciens) => anciens.slice(0, -1))}
              >
                Retirer le dernier sommet
              </button>
              <button
                type="button"
                className="btn-primaire"
                disabled={sommets.length < 3 || ferme}
                onClick={fermerPolygone}
              >
                Fermer le polygone
              </button>
              <button type="button" className="btn-neutre" onClick={annulerTrace} disabled={sommets.length === 0}>
                Annuler le tracé
              </button>
            </div>
            <button type="submit" className="btn-secondaire" disabled={envoi || !ferme || nom.trim().length < 2}>
              {envoi ? 'Création…' : 'Créer le quartier (fermé au service)'}
            </button>
            <p className="aide">
              Tout quartier créé démarre fermé : son ouverture est une action distincte, journalisée.
            </p>
          </form>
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

      <section>
        <h2 className="titre-section mb-2">Quartiers enregistrés</h2>
        {charge && quartiers.length === 0 ? <Chargement libelle="Chargement des quartiers…" /> : null}
        {erreur ? <MessageErreur message={erreur} onReessayer={() => void charger()} /> : null}
        {!charge && !erreur ? (
          quartiers.length > 0 ? (
            <Tableau
              colonnes={colonnes}
              lignes={quartiers}
              cleLigne={(quartier) => quartier.id}
              messageVide="Aucun quartier enregistré."
            />
          ) : (
            <EtatVide message="Aucun quartier enregistré : tracez le premier quartier avec le formulaire ci-dessus." />
          )
        ) : null}
        <p className="mt-2 text-xs text-slate-500">
          Sur la carte : vert pour un quartier ouvert au service, gris pour un quartier fermé, ambre
          pour le tracé en cours.
        </p>
      </section>
    </div>
  );
}
