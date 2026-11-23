import type { Metadata } from 'next';
import { EnTete } from '@/composants/EnTete';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Console EcoCollecte',
    template: '%s — Console EcoCollecte',
  },
  description:
    "Console d'exploitation et d'administration du service de collecte EcoCollecte (arrondissement de Yaoundé VI).",
};

export default function DispositionRacine({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="flex min-h-screen flex-col">
        <EnTete />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
          {children}
        </main>
        <footer className="border-t border-slate-200 bg-white py-3 text-center text-xs text-slate-500">
          EcoCollecte — arrondissement de Yaoundé VI. Console web opérateur et administrateur.
        </footer>
      </body>
    </html>
  );
}
