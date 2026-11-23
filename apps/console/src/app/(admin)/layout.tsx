'use client';

/*
 * Disposition de l'espace administrateur (groupe « (admin) »).
 * Garde d'accès : session présente et rôle administrateur uniquement.
 */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { lireSession } from '@/lib/client-api';
import { Chargement } from '@/composants/EtatEcran';

type Etat = 'verification' | 'accede' | 'refuse';

export default function DispositionAdministrateur({ children }: { children: React.ReactNode }) {
  const routeur = useRouter();
  const [etat, setEtat] = useState<Etat>('verification');

  useEffect(() => {
    const session = lireSession();
    if (!session) {
      routeur.replace('/');
      return;
    }
    setEtat(session.role === 'ADMINISTRATEUR' ? 'accede' : 'refuse');
  }, [routeur]);

  if (etat === 'verification') {
    return <Chargement libelle="Vérification de la session…" />;
  }

  if (etat === 'refuse') {
    return (
      <div className="carte mx-auto max-w-lg p-8 text-center">
        <h1 className="titre-page">Accès réservé</h1>
        <p className="mt-2 text-sm text-slate-600">
          L&apos;espace administrateur est réservé aux comptes administrateur. Les routes
          d&apos;exploitation restent accessibles depuis l&apos;espace opérateur.
        </p>
        <Link href="/" className="btn-primaire mt-4">
          Retour à la connexion
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="titre-page">Espace administrateur</h1>
        <p className="text-sm text-slate-500">
          Comptes, quartiers, paramétrage, intégrations, traçabilité et sauvegardes
        </p>
      </div>
      {children}
    </div>
  );
}
