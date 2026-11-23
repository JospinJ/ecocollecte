'use client';

/*
 * Carte d'indicateur (chiffre clé) : libellé, valeur formatée, tonalité.
 * Utilisée par le tableau de bord opérateur et la page des indicateurs.
 */

type Tonalite = 'primaire' | 'secondaire' | 'accent' | 'neutre' | 'rouge';

const TONALITES: Record<Tonalite, string> = {
  primaire: 'border-l-primaire-700',
  secondaire: 'border-l-secondaire-600',
  accent: 'border-l-accent-500',
  neutre: 'border-l-slate-400',
  rouge: 'border-l-red-600',
};

interface PropsCarteIndicateur {
  libelle: string;
  valeur: string;
  aide?: string;
  tonalite?: Tonalite;
}

export function CarteIndicateur({ libelle, valeur, aide, tonalite = 'primaire' }: PropsCarteIndicateur) {
  return (
    <div className={`carte border-l-4 p-4 ${TONALITES[tonalite]}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{libelle}</p>
      <p className="mt-1 text-2xl font-semibold text-slate-800">{valeur}</p>
      {aide ? <p className="mt-1 text-xs text-slate-500">{aide}</p> : null}
    </div>
  );
}

/** Barre de progression sobre (taux d'honorisation, etc.). */
export function BarreProgression({ valeur, libelle }: { valeur: number; libelle: string }) {
  const largeur = Math.min(100, Math.max(0, valeur));
  return (
    <div className="carte p-4">
      <div className="flex items-center justify-between text-xs font-medium text-slate-500">
        <span>{libelle}</span>
        <span>{`${valeur.toFixed(1).replace('.', ',')} %`}</span>
      </div>
      <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-slate-200" role="progressbar">
        <div
          className={`h-full rounded-full ${valeur >= 80 ? 'bg-secondaire-600' : valeur >= 50 ? 'bg-accent-500' : 'bg-red-500'}`}
          style={{ width: `${largeur}%` }}
        />
      </div>
    </div>
  );
}
