'use client';

/*
 * États d'écran partagés : chargement, message d'erreur, état vide.
 * Toutes les pages de la console les utilisent pour un rendu homogène.
 */

export function Chargement({ libelle = 'Chargement en cours…' }: { libelle?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500">
      <span
        className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-primaire-700 border-t-transparent"
        aria-hidden="true"
      />
      <span>{libelle}</span>
    </div>
  );
}

export function MessageErreur({ message, onReessayer }: { message: string; onReessayer?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
    >
      <span>{message}</span>
      {onReessayer ? (
        <button type="button" className="btn-neutre" onClick={onReessayer}>
          Réessayer
        </button>
      ) : null}
    </div>
  );
}

export function EtatVide({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
      {message}
    </div>
  );
}
