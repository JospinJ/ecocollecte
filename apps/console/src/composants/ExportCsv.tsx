'use client';

/*
 * Export CSV côté client (indicateurs par quartier, listes d'audit…).
 * Séparateur « ; » et BOM UTF-8 : ouverture directe dans un tableur français.
 */

interface PropsExportCsv {
  nomFichier: string;
  colonnes: { cle: string; libelle: string }[];
  lignes: Record<string, string | number | boolean | null | undefined>[];
  libelleBouton?: string;
}

function echapper(valeur: string | number | boolean | null | undefined): string {
  const texte = valeur === null || valeur === undefined ? '' : String(valeur);
  if (/[";\n\r]/.test(texte)) {
    return `"${texte.replaceAll('"', '""')}"`;
  }
  return texte;
}

export function ExportCsv({
  nomFichier,
  colonnes,
  lignes,
  libelleBouton = 'Exporter en CSV',
}: PropsExportCsv) {
  function exporter(): void {
    const entete = colonnes.map((colonne) => echapper(colonne.libelle)).join(';');
    const corps = lignes
      .map((ligne) => colonnes.map((colonne) => echapper(ligne[colonne.cle])).join(';'))
      .join('\r\n');
    const contenu = `\uFEFF${entete}\r\n${corps}`;
    const blob = new Blob([contenu], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = nomFichier.endsWith('.csv') ? nomFichier : `${nomFichier}.csv`;
    document.body.appendChild(lien);
    lien.click();
    document.body.removeChild(lien);
    URL.revokeObjectURL(url);
  }

  return (
    <button
      type="button"
      className="btn-neutre"
      onClick={exporter}
      disabled={lignes.length === 0}
      title="Génère le fichier CSV dans votre navigateur, sans envoi au serveur"
    >
      {libelleBouton}
    </button>
  );
}
