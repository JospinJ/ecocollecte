'use client';

/*
 * Tableau générique : tri par colonne (ascendant/descendant), pagination
 * simple et état vide en français. Les colonnes fournissent soit un
 * « rendu » libre, soit une « valeur » servant au tri.
 */

import { useMemo, useState, type ReactNode } from 'react';

export interface Colonne<T> {
  /** Clé technique (sert au tri et au rendu par défaut). */
  cle: string;
  libelle: string;
  alignement?: 'gauche' | 'centre' | 'droite';
  /** Rendu riche de la cellule (badge, boutons…). */
  rendu?: (ligne: T) => ReactNode;
  /** Valeur servant au tri ; par défaut la propriété « cle » de la ligne. */
  valeur?: (ligne: T) => string | number;
  /** Mettre « false » pour désactiver le tri sur la colonne. */
  triable?: boolean;
}

interface PropsTableau<T> {
  colonnes: Colonne<T>[];
  lignes: T[];
  cleLigne: (ligne: T) => string;
  messageVide?: string;
  taillePage?: number;
}

const CLASSES_ALIGNEMENT: Record<string, string> = {
  gauche: 'text-left',
  centre: 'text-center',
  droite: 'text-right',
};

export function Tableau<T>({
  colonnes,
  lignes,
  cleLigne,
  messageVide = 'Aucune donnée à afficher.',
  taillePage = 10,
}: PropsTableau<T>) {
  const [cleTri, setCleTri] = useState<string | null>(null);
  const [sensTri, setSensTri] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const lignesTriees = useMemo(() => {
    if (!cleTri) {
      return lignes;
    }
    const colonne = colonnes.find((c) => c.cle === cleTri);
    if (!colonne) {
      return lignes;
    }
    const valeur = colonne.valeur ?? ((ligne: T) => {
      const brut = (ligne as Record<string, unknown>)[colonne.cle];
      return brut === undefined || brut === null ? '' : String(brut);
    });
    const copie = [...lignes];
    copie.sort((a, b) => {
      const va = valeur(a);
      const vb = valeur(b);
      if (typeof va === 'number' && typeof vb === 'number') {
        return va - vb;
      }
      return String(va).localeCompare(String(vb), 'fr', { numeric: true });
    });
    return sensTri === 'asc' ? copie : copie.reverse();
  }, [lignes, cleTri, sensTri, colonnes]);

  const nombrePages = Math.max(1, Math.ceil(lignesTriees.length / taillePage));
  const pageCourante = Math.min(page, nombrePages);
  const debut = (pageCourante - 1) * taillePage;
  const pageVisible = lignesTriees.slice(debut, debut + taillePage);

  function basculerTri(colonne: Colonne<T>): void {
    if (colonne.triable === false) {
      return;
    }
    if (cleTri === colonne.cle) {
      setSensTri(sensTri === 'asc' ? 'desc' : 'asc');
    } else {
      setCleTri(colonne.cle);
      setSensTri('asc');
    }
    setPage(1);
  }

  if (lignes.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
        {messageVide}
      </div>
    );
  }

  return (
    <div className="carte overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              {colonnes.map((colonne) => (
                <th
                  key={colonne.cle}
                  scope="col"
                  className={`px-3 py-2 font-semibold text-slate-600 ${
                    CLASSES_ALIGNEMENT[colonne.alignement ?? 'gauche']
                  } ${colonne.triable === false ? '' : 'cursor-pointer select-none hover:bg-slate-100'}`}
                  onClick={() => basculerTri(colonne)}
                  aria-sort={
                    cleTri === colonne.cle ? (sensTri === 'asc' ? 'ascending' : 'descending') : 'none'
                  }
                >
                  {colonne.libelle}
                  {cleTri === colonne.cle ? (
                    <span className="ml-1 text-primaire-700" aria-hidden="true">
                      {sensTri === 'asc' ? '↑' : '↓'}
                    </span>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageVisible.map((ligne) => (
              <tr key={cleLigne(ligne)} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                {colonnes.map((colonne) => (
                  <td
                    key={colonne.cle}
                    className={`px-3 py-2 align-middle ${
                      CLASSES_ALIGNEMENT[colonne.alignement ?? 'gauche']
                    }`}
                  >
                    {colonne.rendu
                      ? colonne.rendu(ligne)
                      : String((ligne as Record<string, unknown>)[colonne.cle] ?? '—')}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
        <span>
          {lignesTriees.length === 0
            ? 'Aucun résultat.'
            : `Affichage ${debut + 1}–${Math.min(debut + taillePage, lignesTriees.length)} sur ${lignesTriees.length}`}
        </span>
        <span className="flex items-center gap-2">
          <button
            type="button"
            className="btn-neutre px-2 py-1 text-xs"
            disabled={pageCourante <= 1}
            onClick={() => setPage(pageCourante - 1)}
          >
            Précédent
          </button>
          <span>
            Page {pageCourante} / {nombrePages}
          </span>
          <button
            type="button"
            className="btn-neutre px-2 py-1 text-xs"
            disabled={pageCourante >= nombrePages}
            onClick={() => setPage(pageCourante + 1)}
          >
            Suivant
          </button>
        </span>
      </div>
    </div>
  );
}
