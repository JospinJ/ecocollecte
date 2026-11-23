'use client';

/*
 * Gestion des comptes et habilitations (UC-21) :
 *  - création de compte par rôle (POST /admin/comptes), avec quartier de
 *    rattachement et raison sociale pour les opérateurs ;
 *  - activation / suspension (PATCH /admin/comptes/:id).
 * L'API n'expose pas encore de liste directe des comptes : la liste ci-dessous
 * est reconstituée à partir du journal d'audit (actions COMPTE_CREATION et
 * COMPTE_HABILITATION), qui journalise toute opération sensible (règle n° 16).
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CreationCompteSchema } from '@ecocollecte/contrats';
import type { EntreeJournalDTO, QuartierDTO } from '@ecocollecte/contrats';
import { apiConsole, ErreurConsole } from '@/lib/client-api';
import { formaterDateHeure, formaterNombre, libelleRole } from '@/lib/format';
import { BadgeStatut } from '@/composants/BadgeStatut';
import { Tableau, type Colonne } from '@/composants/Tableau';
import { Chargement, EtatVide, MessageErreur } from '@/composants/EtatEcran';

const ROLES = ['MENAGE', 'COLLECTEUR', 'OPERATEUR', 'ADMINISTRATEUR'] as const;

interface CompteRecu {
  id: string;
  role?: string;
  telephone?: string;
  statut?: 'ACTIF' | 'SUSPENDU';
  creeLe: string;
}

function analyserValeur(valeur: string | undefined): { role?: string; telephone?: string } {
  if (!valeur) {
    return {};
  }
  try {
    const analyse = JSON.parse(valeur) as { role?: string; telephone?: string };
    return {
      role: typeof analyse.role === 'string' ? analyse.role : undefined,
      telephone: typeof analyse.telephone === 'string' ? analyse.telephone : undefined,
    };
  } catch {
    return {};
  }
}

export default function PageComptes() {
  const [quartiers, setQuartiers] = useState<QuartierDTO[]>([]);
  const [journaux, setJournaux] = useState<EntreeJournalDTO[]>([]);
  const [comptes, setComptes] = useState<CompteRecu[]>([]);
  const [charge, setCharge] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actionErreur, setActionErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  /* Formulaire de création. */
  const [nom, setNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [role, setRole] = useState<string>('COLLECTEUR');
  const [motDePasse, setMotDePasse] = useState('');
  const [quartierId, setQuartierId] = useState('');
  const [raisonSociale, setRaisonSociale] = useState('');
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    setCharge(true);
    setErreur(null);
    try {
      const [listeQuartiers, entrees] = await Promise.all([
        apiConsole.listerQuartiers(),
        apiConsole.journaux(),
      ]);
      setQuartiers(listeQuartiers);
      setJournaux(entrees);
      /* Reconstitution des comptes récents depuis l'audit. */
      const reconstitues = new Map<string, CompteRecu>();
      for (const entree of entrees) {
        if (entree.action === 'COMPTE_CREATION') {
          const { role: roleCree, telephone: telephoneCree } = analyserValeur(entree.valeurApres);
          reconstitues.set(entree.cible, {
            id: entree.cible,
            role: roleCree,
            telephone: telephoneCree,
            creeLe: entree.horodatage,
          });
        }
      }
      for (const entree of entrees) {
        if (entree.action === 'COMPTE_HABILITATION') {
          const existant = reconstitues.get(entree.cible);
          if (existant) {
            existant.statut = entree.valeurApres === 'SUSPENDU' ? 'SUSPENDU' : 'ACTIF';
          }
        }
      }
      setComptes(
        Array.from(reconstitues.values()).sort(
          (a, b) => new Date(b.creeLe).getTime() - new Date(a.creeLe).getTime(),
        ),
      );
    } catch (cause) {
      setErreur(
        cause instanceof ErreurConsole
          ? cause.message
          : 'Impossible de charger les comptes pour le moment.',
      );
    } finally {
      setCharge(false);
    }
  }, []);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function creer(evenement: React.FormEvent): Promise<void> {
    evenement.preventDefault();
    setActionErreur(null);
    setMessage(null);
    const corps = {
      nom,
      telephone,
      role,
      motDePasse,
      ...(quartierId ? { quartierId } : {}),
      ...(role === 'OPERATEUR' && raisonSociale.trim() ? { raisonSociale: raisonSociale.trim() } : {}),
    };
    const valide = CreationCompteSchema.safeParse(corps);
    if (!valide.success) {
      setActionErreur(
        'Vérifiez la saisie : nom de 2 caractères minimum, téléphone de 9 chiffres minimum, mot de passe de 8 caractères minimum.',
      );
      return;
    }
    setEnvoi(true);
    try {
      const resultat = await apiConsole.creerCompte(valide.data);
      setMessage(`Compte ${libelleRole(role).toLowerCase()} créé (identifiant ${resultat.id}).`);
      setNom('');
      setTelephone('');
      setMotDePasse('');
      setRaisonSociale('');
      await charger();
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole ? cause.message : 'La création du compte a échoué. Réessayez.',
      );
    } finally {
      setEnvoi(false);
    }
  }

  async function changerStatut(compte: CompteRecu, statut: 'ACTIF' | 'SUSPENDU'): Promise<void> {
    const libelle = statut === 'SUSPENDU' ? 'suspendre' : 'réactiver';
    if (!window.confirm(`Confirmer : ${libelle} le compte ${compte.telephone ?? compte.id} ?`)) {
      return;
    }
    setActionErreur(null);
    setEnCours(compte.id);
    try {
      await apiConsole.changerStatutCompte(compte.id, statut);
      setMessage(`Compte ${compte.telephone ?? compte.id} ${statut === 'SUSPENDU' ? 'suspendu' : 'réactivé'}.`);
      await charger();
    } catch (cause) {
      setActionErreur(
        cause instanceof ErreurConsole ? cause.message : "Le changement d'habilitation a échoué.",
      );
    } finally {
      setEnCours(null);
    }
  }

  const colonnes: Colonne<CompteRecu>[] = useMemo(
    () => [
      { cle: 'id', libelle: 'Identifiant', triable: true },
      {
        cle: 'role',
        libelle: 'Rôle',
        rendu: (compte) => (compte.role ? libelleRole(compte.role) : '—'),
        triable: true,
      },
      { cle: 'telephone', libelle: 'Téléphone', rendu: (compte) => compte.telephone ?? '—', triable: true },
      {
        cle: 'statut',
        libelle: 'Statut',
        rendu: (compte) =>
          compte.statut ? <BadgeStatut statut={compte.statut} /> : <BadgeStatut statut="ACTIF" />,
        triable: true,
      },
      {
        cle: 'creeLe',
        libelle: 'Créé le',
        rendu: (compte) => formaterDateHeure(compte.creeLe),
        triable: true,
      },
      {
        cle: 'actions',
        libelle: 'Habilitations',
        triable: false,
        rendu: (compte) => (
          <span className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-danger"
              disabled={enCours === compte.id || compte.statut === 'SUSPENDU'}
              onClick={() => void changerStatut(compte, 'SUSPENDU')}
            >
              Suspendre
            </button>
            <button
              type="button"
              className="btn-secondaire"
              disabled={enCours === compte.id || compte.statut === 'ACTIF'}
              onClick={() => void changerStatut(compte, 'ACTIF')}
            >
              Réactiver
            </button>
          </span>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enCours],
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="carte p-4">
        <h2 className="titre-section">Créer un compte</h2>
        <p className="mt-1 text-xs text-slate-500">
          Opérateurs et administrateurs ne peuvent pas s&apos;inscrire eux-mêmes : ils sont créés ici
          (c.f. contrats d&apos;authentification). Le quartier de rattachement est facultatif selon le rôle.
        </p>
        <form className="mt-4 grid gap-4 md:grid-cols-2" onSubmit={creer}>
          <div>
            <label htmlFor="nom" className="etiquette">
              Nom complet
            </label>
            <input id="nom" className="champ" value={nom} onChange={(e) => setNom(e.target.value)} required />
          </div>
          <div>
            <label htmlFor="telephone-compte" className="etiquette">
              Téléphone
            </label>
            <input
              id="telephone-compte"
              type="tel"
              className="champ"
              placeholder="+237 6XX XX XX XX"
              value={telephone}
              onChange={(e) => setTelephone(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="role" className="etiquette">
              Rôle
            </label>
            <select id="role" className="champ" value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map((valeur) => (
                <option key={valeur} value={valeur}>
                  {libelleRole(valeur)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="mot-de-passe" className="etiquette">
              Mot de passe initial
            </label>
            <input
              id="mot-de-passe"
              type="password"
              className="champ"
              autoComplete="new-password"
              value={motDePasse}
              onChange={(e) => setMotDePasse(e.target.value)}
              required
            />
            <p className="aide">8 caractères minimum ; l&apos;utilisateur le modifiera à sa guise.</p>
          </div>
          <div>
            <label htmlFor="quartier-compte" className="etiquette">
              Quartier de rattachement (facultatif)
            </label>
            <select
              id="quartier-compte"
              className="champ"
              value={quartierId}
              onChange={(e) => setQuartierId(e.target.value)}
            >
              <option value="">Aucun</option>
              {quartiers.map((quartier) => (
                <option key={quartier.id} value={quartier.id}>
                  {quartier.nom}
                </option>
              ))}
            </select>
          </div>
          {role === 'OPERATEUR' ? (
            <div>
              <label htmlFor="raison-sociale" className="etiquette">
                Raison sociale (opérateur)
              </label>
              <input
                id="raison-sociale"
                className="champ"
                value={raisonSociale}
                onChange={(e) => setRaisonSociale(e.target.value)}
              />
            </div>
          ) : null}
          <div className="flex items-end">
            <button type="submit" className="btn-primaire" disabled={envoi}>
              {envoi ? 'Création…' : 'Créer le compte'}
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
        <h2 className="titre-section mb-2">Comptes récents (journal d&apos;audit)</h2>
        {charge && comptes.length === 0 ? <Chargement libelle="Chargement des comptes…" /> : null}
        {erreur ? <MessageErreur message={erreur} onReessayer={() => void charger()} /> : null}
        {!charge && !erreur ? (
          comptes.length > 0 ? (
            <>
              <Tableau
                colonnes={colonnes}
                lignes={comptes}
                cleLigne={(compte) => compte.id}
                messageVide="Aucun compte créé ou habilité depuis le journal d'audit."
              />
              <p className="mt-2 text-xs text-slate-500">
                Liste reconstituée depuis {formaterNombre(journaux.length)} entrée(s) d&apos;audit —
                le statut affiché est celui de la dernière habilitation enregistrée (ACTIF par défaut).
              </p>
            </>
          ) : (
            <EtatVide message="Aucun compte dans le journal d'audit : créez le premier avec le formulaire ci-dessus." />
          )
        ) : null}
      </section>
    </div>
  );
}
