'use client';

/*
 * En-tête global de la console : bandeau sombre bleu #1F4E79, navigation selon
 * le rôle de la session détectée, bouton de déconnexion. Sur la page de
 * connexion, seule la marque est affichée.
 */

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type SessionConsole, apiConsole, lireSession } from '@/lib/client-api';
import { libelleRole } from '@/lib/format';

const LIENS_ESPACE_OPERATEUR: { href: string; libelle: string }[] = [
  { href: '/tableau-de-bord', libelle: 'Tableau de bord' },
  { href: '/supervision', libelle: 'Supervision' },
  { href: '/demandes', libelle: 'Demandes' },
  { href: '/collecteurs', libelle: 'Collecteurs' },
  { href: '/passages', libelle: 'Passages' },
  { href: '/tarifs', libelle: 'Tarifs' },
  { href: '/indicateurs', libelle: 'Indicateurs' },
];

const LIENS_ESPACE_ADMINISTRATEUR: { href: string; libelle: string }[] = [
  { href: '/comptes', libelle: 'Comptes' },
  { href: '/quartiers', libelle: 'Quartiers' },
  { href: '/parametres', libelle: 'Paramètres' },
  { href: '/integrations', libelle: 'Intégrations' },
  { href: '/journaux', libelle: 'Journaux' },
  { href: '/sauvegardes', libelle: 'Sauvegardes' },
];

export function EnTete() {
  const chemin = usePathname();
  const routeur = useRouter();
  const [session, setSession] = useState<SessionConsole | null>(null);
  const [examine, setExamine] = useState(false);

  useEffect(() => {
    setSession(lireSession());
    setExamine(true);
  }, [chemin]);

  function seDeconnecter(): void {
    apiConsole.deconnexion();
    setSession(null);
    routeur.replace('/');
  }

  const liens =
    session?.role === 'ADMINISTRATEUR'
      ? LIENS_ESPACE_ADMINISTRATEUR
      : session?.role === 'OPERATEUR'
        ? LIENS_ESPACE_OPERATEUR
        : [];

  return (
    <header className="bg-primaire-800 text-white shadow">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <span
            className="flex h-9 w-9 items-center justify-center rounded-md bg-secondaire-600 text-sm font-bold"
            aria-hidden="true"
          >
            EC
          </span>
          <div className="leading-tight">
            <p className="text-base font-semibold">Console EcoCollecte</p>
            <p className="text-xs text-primaire-100">Arrondissement de Yaoundé VI</p>
          </div>
        </div>
        {examine && session ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="hidden text-primaire-100 sm:inline">
              {session.nom || session.telephone} — {libelleRole(session.role)}
            </span>
            {session.role === 'ADMINISTRATEUR' ? (
              <Link
                href="/tableau-de-bord"
                className="rounded-md px-2 py-1 text-xs text-primaire-100 hover:bg-primaire-700"
                title="L'administrateur accède aussi aux vues d'exploitation"
              >
                Espace opérateur
              </Link>
            ) : null}
            <button
              type="button"
              onClick={seDeconnecter}
              className="rounded-md border border-primaire-300 px-3 py-1 text-sm text-white hover:bg-primaire-700"
            >
              Se déconnecter
            </button>
          </div>
        ) : (
          <span className="text-xs text-primaire-100">
            {examine ? 'Non connecté' : 'Console d’exploitation et d’administration'}
          </span>
        )}
      </div>
      {liens.length > 0 && chemin !== '/' ? (
        <nav aria-label="Navigation principale" className="bg-primaire-700">
          <ul className="mx-auto flex max-w-7xl flex-wrap gap-1 px-4 py-1.5 text-sm">
            {liens.map((lien) => (
              <li key={lien.href}>
                <Link
                  href={lien.href}
                  className={`inline-block rounded-md px-3 py-1.5 transition-colors ${
                    chemin === lien.href || chemin.startsWith(`${lien.href}/`)
                      ? 'bg-white text-primaire-800 font-medium'
                      : 'text-primaire-50 hover:bg-primaire-600'
                  }`}
                >
                  {lien.libelle}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
