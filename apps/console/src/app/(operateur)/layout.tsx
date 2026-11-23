'use client';

/*
 * Disposition de l'espace opérateur (routes sans préfixe, groupe « (operateur) »).
 * Garde d'accès : session présente et rôle opérateur ou administrateur
 * (l'API autorise aussi l'administrateur sur les routes d'exploitation).
 */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { type SessionConsole, lireSession } from '@/lib/client-api';
import { Chargement } from '@/composants/EtatEcran';

type Etat = 'verification' | 'accede' | 'refuse';

export default function DispositionOperateur({ children }: { children: React.ReactNode }) {
  const routeur = useRouter();
  const [etat, setEtat] = useState<Etat>('verification');
  const [session, setSession] = useState<SessionConsole | null>(null);

  useEffect(() => {
    const lue = lireSession();
    if (!lue) {
      routeur.replace('/');
      return;
    }
    setSession(lue);
    setEtat(lue.role === 'OPERATEUR' || lue.role === 'ADMINISTRATEUR' ? 'accede' : 'refuse');
  }, [routeur]);

  if (etat === 'verification') {
    return <Chargement libelle="Vérification de la session…" />;
  }

  if (etat === 'refuse') {
    return (
      <div className="carte mx-auto max-w-lg p-8 text-center">
        <h1 className="titre-page">Accès réservé</h1>
        <p className="mt-2 text-sm text-slate-600">
          L&apos;espace opérateur est réservé aux comptes opérateur et administrateur. Votre rôle
          actuel ne permet pas d&apos;y accéder.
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
        <h1 className="titre-page">Espace opérateur</h1>
        <p className="text-sm text-slate-500">
          Supervision, affectation, planification et suivi de l&apos;activité
          {session?.nom ? ` — ${session.nom}` : ''}
        </p>
      </div>
      {children}
    </div>
  );
}
