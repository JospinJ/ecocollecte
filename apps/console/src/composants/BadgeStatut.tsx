'use client';

/*
 * Badge de statut : libellé français + couleur sobre (vert pour les succès,
 * ambre pour les attentes, rouge pour les échecs, gris pour les états neutres).
 */

import { couleurStatut, libelleStatut } from '@/lib/format';

export function BadgeStatut({ statut }: { statut: string }) {
  return <span className={`badge ${couleurStatut(statut)}`}>{libelleStatut(statut)}</span>;
}
