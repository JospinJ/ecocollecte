import { PARAMETRES_DEFAUT } from '@ecocollecte/noyau';
import { BusEvenementsEnMemoire } from '@ecocollecte/noyau';
import type { BusEvenements, Horloge } from '@ecocollecte/noyau';

/**
 * Bus d'événements de domaine, instance unique partagée par tous les modules.
 * Chaque module s'y abonne et y publie : c'est le mécanisme qui relie les
 * modules sans dépendance circulaire (exigence d'architecture du dossier de conception).
 */
export const BUS_EVENEMENTS = Symbol('BUS_EVENEMENTS');

export const busPartage: BusEvenements = new BusEvenementsEnMemoire();

export const fournisseurBus = {
  provide: BUS_EVENEMENTS,
  useValue: busPartage,
};

/** Horloge système unique — injectée aux cas d'utilisation. */
export const HORLOGE = Symbol('HORLOGE');

export const horlogeSysteme: Horloge = { maintenant: () => new Date() };

export const fournisseurHorloge = {
  provide: HORLOGE,
  useValue: horlogeSysteme,
};

/** Paramètres effectifs du service (défauts du noyau, surchargeables par l'administrateur). */
export function parametresDefaut() {
  return PARAMETRES_DEFAUT;
}
