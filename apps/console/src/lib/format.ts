/*
 * Formatage partagé de la console : montants en FCFA, dates et heures
 * françaises, libellés et couleurs des statuts du domaine.
 * Aucune dépendance au DOM : utilisable côté client comme côté tests.
 */

const FORMAT_FCFA = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
const FORMAT_NOMBRE = new Intl.NumberFormat('fr-FR');
const FORMAT_DATE = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short' });
const FORMAT_DATE_HEURE = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const FORMAT_HEURE = new Intl.DateTimeFormat('fr-FR', { timeStyle: 'short' });

/** 1250 -> « 1 250 FCFA » (les demandes portent des montants entiers). */
export function formaterFcfa(montant: number): string {
  return `${FORMAT_FCFA.format(Math.round(montant))} FCFA`;
}

export function formaterNombre(valeur: number): string {
  return FORMAT_NOMBRE.format(valeur);
}

/** 87.5 -> « 87,5 % » */
export function formaterPourcentage(valeur: number, decimales = 1): string {
  return `${valeur.toFixed(decimales).replace('.', ',')} %`;
}

/** Date ISO ou Date -> « 07/02/2025 ». */
export function formaterDate(valeur: string | Date): string {
  try {
    return FORMAT_DATE.format(new Date(valeur));
  } catch {
    return String(valeur);
  }
}

/** Date ISO ou Date -> « 07/02/2025, 09:12 ». */
export function formaterDateHeure(valeur: string | Date): string {
  try {
    return FORMAT_DATE_HEURE.format(new Date(valeur));
  } catch {
    return String(valeur);
  }
}

export function formaterHeure(valeur: string | Date): string {
  try {
    return FORMAT_HEURE.format(new Date(valeur));
  } catch {
    return String(valeur);
  }
}

/** Libellés français des énumérations exposées par les contrats. */
export const LIBELLES_STATUT: Record<string, string> = {
  // Statuts de demande
  EN_ATTENTE: 'En attente',
  AFFECTEE: 'Affectée',
  EN_COURS: 'En cours',
  REALISEE: 'Réalisée',
  CONFIRMEE: 'Confirmée',
  ANNULEE: 'Annulée',
  NON_HONOREE: 'Non honorée',
  // Types de demande
  PONCTUELLE: 'Ponctuelle',
  ABONNEMENT: 'Abonnement',
  PASSAGE_PLANIFIE: 'Passage planifié',
  // Statuts de passage
  PLANIFIE: 'Planifié',
  PUBLIE: 'Publié',
  TERMINE: 'Terminé',
  // Statuts de paiement
  INITIE: 'Initié',
  ECHOUE: 'Échoué',
  REMBOURSE: 'Remboursé',
  // Statuts de compte / sauvegarde
  ACTIF: 'Actif',
  SUSPENDU: 'Suspendu',
  TERMINEE: 'Terminée',
  ECHEC: 'Échec',
  // Rôles
  MENAGE: 'Ménage',
  COLLECTEUR: 'Collecteur',
  OPERATEUR: 'Opérateur',
  ADMINISTRATEUR: 'Administrateur',
  // Moyens de paiement
  MOMO: 'MTN MoMo',
  ORANGE_MONEY: 'Orange Money',
  ESPECES: 'Espèces',
  POINTS: 'Points',
  // Scénarios du panneau de simulation
  SUCCES: 'Succès',
  SOLDE_INSUFFISANT: 'Solde insuffisant',
  DELAI_ATTENTE: "Délai d'attente",
  DOUBLE_DEBIT: 'Double débit',
};

/** Libellés des passerelles de paiement actives. */
export const LIBELLES_PASSERELLE: Record<string, string> = {
  simulee: 'Passerelle simulée (démonstration)',
  momo: 'MTN MoMo',
  orange: 'Orange Money',
};

export function libelleStatut(statut: string): string {
  return LIBELLES_STATUT[statut] ?? statut.replace(/_/g, ' ');
}

export function libellePasserelle(passerelle: string): string {
  return LIBELLES_PASSERELLE[passerelle] ?? passerelle;
}

export function libelleRole(role: string): string {
  return LIBELLES_STATUT[role] ?? role;
}

/** Classes Tailwind des badges, par statut (vert = succès, ambre = attente). */
export const COULEURS_STATUT: Record<string, string> = {
  EN_ATTENTE: 'bg-accent-100 text-accent-800',
  AFFECTEE: 'bg-sky-100 text-sky-800',
  EN_COURS: 'bg-sky-100 text-sky-800',
  REALISEE: 'bg-indigo-100 text-indigo-800',
  CONFIRMEE: 'bg-secondaire-100 text-secondaire-800',
  ANNULEE: 'bg-slate-200 text-slate-600',
  NON_HONOREE: 'bg-red-100 text-red-700',
  PLANIFIE: 'bg-slate-100 text-slate-600',
  PUBLIE: 'bg-sky-100 text-sky-800',
  TERMINE: 'bg-secondaire-100 text-secondaire-800',
  TERMINEE: 'bg-secondaire-100 text-secondaire-800',
  INITIE: 'bg-accent-100 text-accent-800',
  ECHOUE: 'bg-red-100 text-red-700',
  REMBOURSE: 'bg-slate-200 text-slate-600',
  ACTIF: 'bg-secondaire-100 text-secondaire-800',
  SUSPENDU: 'bg-red-100 text-red-700',
  ECHEC: 'bg-red-100 text-red-700',
  SUCCES: 'bg-secondaire-100 text-secondaire-800',
  SOLDE_INSUFFISANT: 'bg-accent-100 text-accent-800',
  DELAI_ATTENTE: 'bg-sky-100 text-sky-800',
  DOUBLE_DEBIT: 'bg-red-100 text-red-700',
};

export function couleurStatut(statut: string): string {
  return COULEURS_STATUT[statut] ?? 'bg-slate-100 text-slate-700';
}

/** Couleurs de points posés sur la carte (codes hexadécimaux MapLibre). */
export const COULEURS_CARTE: Record<string, string> = {
  EN_ATTENTE: '#F59E0B',
  AFFECTEE: '#0284C7',
  EN_COURS: '#1F4E79',
  REALISEE: '#6366F1',
  CONFIRMEE: '#2E7D32',
  ANNULEE: '#94A3B8',
  NON_HONOREE: '#DC2626',
};

export function couleurPointCarte(statut: string): string {
  return COULEURS_CARTE[statut] ?? '#1F4E79';
}
