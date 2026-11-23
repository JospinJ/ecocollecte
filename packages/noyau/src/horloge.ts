/**
 * Horloge du système : unique source de temps du domaine.
 * Les cas d'utilisaton ne lisent jamais « new Date() » directement — ils interrogent
 * le port Horloge, ce qui permet de figer le temps dans les tests et de respecter
 * l'horodatage pris sur le terrain.
 */
export interface Horloge {
  maintenant(): Date;
}

/** Horloge système de production. */
export class HorlogeSysteme implements Horloge {
  maintenant(): Date {
    return new Date();
  }
}

/** Horloge figée, à usage de tests : l'heure ne bouge que sur décision du test. */
export class HorlogeFixe implements Horloge {
  constructor(private instant: Date) {}

  maintenant(): Date {
    return new Date(this.instant.getTime());
  }

  avancer(milliseconds: number): void {
    this.instant = new Date(this.instant.getTime() + milliseconds);
  }
}
