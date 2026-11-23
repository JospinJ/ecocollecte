'use client';

/*
 * Page de connexion de la console : téléphone + mot de passe.
 * Les comptes de démonstration créés par le jeu de données de l'API
 * (« pnpm seed » côté apps/api) sont rappelés ici ; un clic préremplit
 * le formulaire. Une session déjà ouverte redirige vers son espace.
 */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ConnexionSchema } from '@ecocollecte/contrats';
import { ErreurConsole, apiConsole, lireSession } from '@/lib/client-api';
import { libelleRole } from '@/lib/format';

const COMPTES_DEMONSTRATION: {
  role: 'ADMINISTRATEUR' | 'OPERATEUR' | 'COLLECTEUR' | 'MENAGE';
  telephone: string;
  motDePasse: string;
}[] = [
  { role: 'ADMINISTRATEUR', telephone: '+237600000001', motDePasse: 'Demo1234' },
  { role: 'OPERATEUR', telephone: '+237600000002', motDePasse: 'Demo1234' },
  { role: 'COLLECTEUR', telephone: '+237600000011', motDePasse: 'Demo1234' },
  { role: 'MENAGE', telephone: '+237600000021', motDePasse: 'Demo1234' },
];

export default function PageConnexion() {
  const routeur = useRouter();
  const [telephone, setTelephone] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  /* Une session déjà ouverte part directement vers son espace. */
  useEffect(() => {
    const session = lireSession();
    if (!session) {
      return;
    }
    routeur.replace(session.role === 'ADMINISTRATEUR' ? '/comptes' : '/tableau-de-bord');
  }, [routeur]);

  async function seConnecter(evenement: React.FormEvent): Promise<void> {
    evenement.preventDefault();
    setErreur(null);
    const valide = ConnexionSchema.safeParse({ telephone, motDePasse });
    if (!valide.success) {
      setErreur(
        'Saisissez un numéro de téléphone (9 caractères minimum) et un mot de passe de 8 caractères minimum.',
      );
      return;
    }
    setEnCours(true);
    try {
      const session = await apiConsole.connexion(telephone, motDePasse);
      if (session.role !== 'OPERATEUR' && session.role !== 'ADMINISTRATEUR') {
        setErreur(
          `Ce compte est un ${libelleRole(session.role).toLowerCase()} : la console est réservée aux opérateurs et administrateurs.`,
        );
        apiConsole.deconnexion();
        return;
      }
      routeur.replace(session.role === 'ADMINISTRATEUR' ? '/comptes' : '/tableau-de-bord');
    } catch (cause) {
      const message =
        cause instanceof ErreurConsole
          ? cause.message
          : 'Connexion impossible pour le moment. Réessayez.';
      setErreur(message);
    } finally {
      setEnCours(false);
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-6 lg:grid-cols-[1fr_320px]">
      <section className="carte p-6">
        <h1 className="titre-page">Connexion à la console</h1>
        <p className="mt-1 text-sm text-slate-500">
          Accès réservé aux opérateurs de collecte et aux administrateurs du service EcoCollecte.
        </p>
        <form className="mt-6 flex flex-col gap-4" onSubmit={seConnecter}>
          <div>
            <label htmlFor="telephone" className="etiquette">
              Téléphone
            </label>
            <input
              id="telephone"
              name="telephone"
              type="tel"
              autoComplete="tel"
              className="champ"
              placeholder="+237 6XX XX XX XX"
              value={telephone}
              onChange={(evenement) => setTelephone(evenement.target.value)}
              required
            />
            <p className="aide">Identifiant du compte : numéro de téléphone camerounais.</p>
          </div>
          <div>
            <label htmlFor="motDePasse" className="etiquette">
              Mot de passe
            </label>
            <input
              id="motDePasse"
              name="motDePasse"
              type="password"
              autoComplete="current-password"
              className="champ"
              value={motDePasse}
              onChange={(evenement) => setMotDePasse(evenement.target.value)}
              required
            />
          </div>
          {erreur ? (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {erreur}
            </p>
          ) : null}
          <button type="submit" className="btn-primaire" disabled={enCours}>
            {enCours ? 'Connexion en cours…' : 'Se connecter'}
          </button>
        </form>
      </section>

      <aside className="carte h-fit p-6">
        <h2 className="titre-section">Comptes de démonstration</h2>
        <p className="mt-1 text-xs text-slate-500">
          Comptes créés par le jeu de données de démonstration de l&apos;API (commande « pnpm seed »
          du monorepo) — voir le README de la console. Cliquez pour préremplir le formulaire.
        </p>
        <ul className="mt-4 flex flex-col gap-2">
          {COMPTES_DEMONSTRATION.map((compte) => (
            <li key={compte.telephone}>
              <button
                type="button"
                className="btn-neutre w-full justify-between text-left"
                onClick={() => {
                  setTelephone(compte.telephone);
                  setMotDePasse(compte.motDePasse);
                  setErreur(null);
                }}
              >
                <span className="font-medium">{libelleRole(compte.role)}</span>
                <span className="text-xs text-slate-500">{compte.telephone}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-slate-500">
          Les mots de passe de démonstration sont fournis par le seed de l&apos;API ; la liste
          faisant foi est celle du README du monorepo.
        </p>
      </aside>
    </div>
  );
}
