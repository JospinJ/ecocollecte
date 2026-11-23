'use client';

/*
 * Planification des passages fixes par quartier (UC-17) :
 *  - création (POST /exploitation/passages) : quartier, date, plage horaire,
 *    collecteurs mobilisés ;
 *  - publication du planning (POST /exploitation/passages/:id/publication),
 *    qui déclenche les tournées et les rappels aux ménages inscrits.
 * Les quartiers proposés sont ceux rencontrés dans les demandes du jour :
 * l'API d'exploitation n'expose pas de liste dédiée aux opérateurs.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CreationPassageSchema } from '@ecocollecte/contrats';
import type { CollecteurExploitationDTO, DemandeDTO, PassagePlanifieDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import { formaterDate, formaterNombre, libelleStatut } from '@/lib/format';
import { BadgeStatut } from '@/composants/BadgeStatut';
import { Tableau, type Colonne } from '@/composants/Tableau';
import { Chargement, EtatVide, MessageErreur } from '@/composants/EtatEcran';

const PLAGES_PREDEFINIES = ['07h00-10h00', '10h00-13h00', '13h00-16h00', '15h00-18h00'];
const MOTIF_PLAGE = /^\d{2}h\d{2}-\d{2}h\d{2}$/;

export default function PagePassages() {
  const [passages, setPassages] = useState<PassagePlanifieDTO[]>([]);
  const [collecteurs, setCollecteurs] = useState<CollecteurExploitationDTO[]>([]);
  const [quartiers, setQuartiers] = useState<{ id: string; nom: string }[]>([]);
  const [charge, setCharge] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actionErreur, setActionErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  /* Formulaire de création. */
  const [quartierId, setQuartierId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [plageChoisie, setPlageChoisie] = useState(PLAGES_PREDEFINIES[0] ?? '07h00-10h00');
  const [plageLibre, setPlageLibre] = useState('');
  const [collecteursChoisis, setCollecteursChoisis] = useState<string[]>([]);
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    setCharge(true);
    setErreur(null);
    try {
      const [listePassages, listeCollecteurs, listeDemandes] = await Promise.all([
        apiConsole.listerPassages(),
        apiConsole.listerCollecteurs(),
        apiConsole.listerDemandes(),
      ]);
      setPassages(listePassages);
      setCollecteurs(listeCollecteurs);
      const vus = new Map<string, string>();
      for (const demande of listeDemandes) {
        if (!vus.has(demande.quartierId)) {
          vus.set(demande.quartierId, demande.quartierNom || demande.quartierId);
        }
      }
      for (const collecteur of listeCollecteurs) {
        if (!vus.has(collecteur.quartierId)) {
          vus.set(collecteur.quartierId, collecteur.quartierId);
        }
      }
      const options = Array.from(vus.entries()).map(([id, nom]) => ({ id, nom }));
      setQuartiers(options);
      setQuartierId((courant) => courant || options[0]?.id || '');
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole ? cause.message : 'Impossible de charger les passages pour le moment.',
      );
    } finally {
      setCharge(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  const plage = plageChoisie === 'libre' ? plageLibre : plageChoisie;

  const libelleQuartier = useMemo(() => {
    const trouve = quartiers.find((quartier) => quartier.id === quartierId);
    return trouve?.nom ?? quartierId;
  }, [quartiers, quartierId]);

  async function creer(evenement: React.FormEvent): Promise<void> {
    evenement.preventDefault();
    setActionErreur(null);
    setMessage(null);
    const corps = {
      quartierId,
      date: new Date(`${date}T00:00:00`).toISOString(),
      plage,
      collecteurIds: collecteursChoisis,
    };
    const valide = CreationPassageSchema.safeParse(corps);
    if (!valide.success || !MOTIF_PLAGE.test(plage)) {
      setActionErreur(
        'Vérifiez le formulaire : quartier et date obligatoires, plage au format « 07h00-10h00 », au moins un collecteur.',
      );
      return;
    }
    setEnvoi(true);
    try {
      const passage = await apiConsole.creerPassage(valide.data);
      setMessage(
        `Passage ${passage.id} planifié pour le ${formaterDate(passage.date)} sur ${libelleQuartier}. Publiez-le pour déclencher les tournées.`,
      );
      setCollecteursChoisis([]);
      await charger();
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole ? cause.message : 'La planification a échoué. Réessayez.',
      );
    } finally {
      setEnvoi(false);
    }
  }

  async function publier(passage: PassagePlanifieDTO): Promise<void> {
    if (!window.confirm(`Publier le planning du ${formaterDate(passage.date)} (${passage.plage}) ?`)) {
      return;
    }
    setActionErreur(null);
    try {
      const publie = await apiConsole.publierPassage(passage.id);
      setMessage(
        `Planning publié (${publie.arrets.length} arrêt(s) préparé(s)) : les ménages inscrits du quartier seront notifiés.`,
      );
      await charger();
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole ? cause.message : 'La publication a échoué. Réessayez.',
      );
    }
  }

  const colonnes: Colonne<PassagePlanifieDTO>[] = [
    { cle: 'id', libelle: 'Passage', triable: true },
    {
      cle: 'quartier',
      libelle: 'Quartier',
      rendu: (p) => p.quartierNom || quartiers.find((q) => q.id === p.quartierId)?.nom || p.quartierId,
      triable: true,
      valeur: (p) => p.quartierNom || p.quartierId,
    },
    { cle: 'date', libelle: 'Date', rendu: (p) => formaterDate(p.date), triable: true },
    { cle: 'plage', libelle: 'Plage', triable: true },
    { cle: 'statut', libelle: 'Statut', rendu: (p) => <BadgeStatut statut={p.statut} />, triable: true },
    {
      cle: 'collecteurIds',
      libelle: 'Collecteurs',
      alignement: 'droite',
      rendu: (p) => `${formaterNombre(p.collecteurIds.length)} mobilisé(s)`,
      triable: true,
      valeur: (p) => p.collecteurIds.length,
    },
    {
      cle: 'arrets',
      libelle: 'Arrêts',
      alignement: 'droite',
      rendu: (p) => (p.statut === 'PLANIFIE' ? '—' : formaterNombre(p.arrets.length)),
      triable: true,
      valeur: (p) => p.arrets.length,
    },
    {
      cle: 'actions',
      libelle: 'Actions',
      triable: false,
      rendu: (p) =>
        p.statut === 'PLANIFIE' ? (
          <button type="button" className="btn-primaire" onClick={() => void publier(p)}>
            Publier
          </button>
        ) : (
          <span className="text-xs text-slate-400">{libelleStatut(p.statut)}</span>
        ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <section className="carte p-4">
        <h2 className="titre-section">Planifier un passage</h2>
        <p className="mt-1 text-xs text-slate-500">
          Le passage est créé au statut « planifié » ; sa publication prépare les arrêts et notifie
          les ménages inscrits du quartier.
        </p>
        <form className="mt-4 grid gap-4 md:grid-cols-2" onSubmit={creer}>
          <div>
            <label htmlFor="quartier" className="etiquette">
              Quartier
            </label>
            <select id="quartier" className="champ" value={quartierId} onChange={(e) => setQuartierId(e.target.value)}>
              {quartiers.length > 0 ? (
                quartiers.map((quartier) => (
                  <option key={quartier.id} value={quartier.id}>
                    {quartier.nom}
                  </option>
                ))
              ) : (
                <option value="">Aucun quartier connu (créez d&apos;abord des demandes)</option>
              )}
            </select>
          </div>
          <div>
            <label htmlFor="date-passage" className="etiquette">
              Date
            </label>
            <input
              id="date-passage"
              type="date"
              className="champ"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="plage" className="etiquette">
              Plage horaire
            </label>
            <select id="plage" className="champ" value={plageChoisie} onChange={(e) => setPlageChoisie(e.target.value)}>
              {PLAGES_PREDEFINIES.map((valeur) => (
                <option key={valeur} value={valeur}>
                  {valeur}
                </option>
              ))}
              <option value="libre">Autre plage (saisie libre)…</option>
            </select>
            {plageChoisie === 'libre' ? (
              <input
                className="champ mt-2"
                placeholder="ex. 08h30-11h30"
                value={plageLibre}
                onChange={(e) => setPlageLibre(e.target.value)}
                aria-label="Plage horaire libre"
              />
            ) : null}
          </div>
          <div className="md:row-span-2">
            <span className="etiquette">Collecteurs mobilisés</span>
            {collecteurs.length > 0 ? (
              <ul className="liste-simple max-h-48 overflow-y-auto text-sm">
                {collecteurs.map((collecteur) => (
                  <li key={collecteur.id} className="flex items-center gap-2 px-3 py-2">
                    <input
                      type="checkbox"
                      id={`collecteur-${collecteur.id}`}
                      checked={collecteursChoisis.includes(collecteur.id)}
                      onChange={(e) =>
                        setCollecteursChoisis((anciens) =>
                          e.target.checked
                            ? [...anciens, collecteur.id]
                            : anciens.filter((id) => id !== collecteur.id),
                        )
                      }
                    />
                    <label htmlFor={`collecteur-${collecteur.id}`} className="flex-1">
                      {collecteur.nom}
                      <span className="ml-2 text-xs text-slate-500">
                        {collecteur.disponible ? 'disponible' : 'indisponible'} —{' '}
                        {formaterNombre(collecteur.missionsDuJour)} mission(s) du jour
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">Aucun collecteur disponible dans la liste.</p>
            )}
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn-primaire" disabled={envoi || quartiers.length === 0}>
              {envoi ? 'Planification…' : 'Planifier le passage'}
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

      <section>
        <h2 className="titre-section mb-2">Passages planifiés et publiés</h2>
        {charge && passages.length === 0 ? <Chargement libelle="Chargement des passages…" /> : null}
        {erreur ? <MessageErreur message={erreur} onReessayer={() => void charger()} /> : null}
        {!charge && !erreur ? (
          passages.length > 0 ? (
            <Tableau
              colonnes={colonnes}
              lignes={passages}
              cleLigne={(p) => p.id}
              messageVide="Aucun passage planifié."
              taillePage={8}
            />
          ) : (
            <EtatVide message="Aucun passage planifié : créez le premier passage avec le formulaire ci-dessus." />
          )
        ) : null}
      </section>
    </div>
  );
}
