import { CreneauInvalide } from './erreurs';
import type { Horloge } from './horloge';

/** Durée minimale d'un créneau de collecte, en minutes. */
export const DUREE_MINIMALE_CRENEAU_MINUTES = 30;

/**
 * Créneau horaire immuable : date de début et de fin.
 * Se vérifie à la construction : futur, fin après début, durée minimale respectée.
 * La règle « créneau au moins 2 heures après l'heure courante » est portée par le
 * cas d'utilisation de création d'une demande (elle ne s'applique pas aux demandes immédiates).
 */
export class Creneau {
  private constructor(
    readonly debut: Date,
    readonly fin: Date,
  ) {
    Object.freeze(this);
  }

  static creer(debut: Date, fin: Date, horloge: Horloge): Creneau {
    if (!(fin > debut)) {
      throw new CreneauInvalide('la fin doit être postérieure au début');
    }
    if (debut.getTime() <= horloge.maintenant().getTime()) {
      throw new CreneauInvalide('le créneau doit être dans le futur');
    }
    if (fin.getTime() - debut.getTime() < DUREE_MINIMALE_CRENEAU_MINUTES * 60_000) {
      throw new CreneauInvalide(
        `la durée minimale est de ${DUREE_MINIMALE_CRENEAU_MINUTES} minutes`,
      );
    }
    return new Creneau(debut, fin);
  }

  contient(instant: Date): boolean {
    return instant >= this.debut && instant <= this.fin;
  }

  dureeMinutes(): number {
    return Math.round((this.fin.getTime() - this.debut.getTime()) / 60_000);
  }
}
