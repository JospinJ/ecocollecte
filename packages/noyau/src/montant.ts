import { MontantInvalide } from './erreurs';

/**
 * Montant en francs CFA : valeur entière, positive ou nulle, immuable.
 * Toute l'arithmétique commerciale du projet passe par cette classe.
 */
export class Montant {
  static readonly ZERO = new Montant(0);

  private constructor(readonly valeur: number) {
    Object.freeze(this);
  }

  static creer(valeur: number): Montant {
    if (!Number.isInteger(valeur) || valeur < 0) {
      throw new MontantInvalide(valeur);
    }
    return new Montant(valeur);
  }

  ajouter(autre: Montant): Montant {
    return new Montant(this.valeur + autre.valeur);
  }

  soustraire(autre: Montant): Montant {
    if (autre.valeur > this.valeur) {
      throw new MontantInvalide(this.valeur - autre.valeur);
    }
    return new Montant(this.valeur - autre.valeur);
  }

  /** Applique une remise exprimée en pourcentage entier (10 = 10 %). */
  appliquerRemise(pourcent: number): Montant {
    if (!Number.isInteger(pourcent) || pourcent < 0 || pourcent > 100) {
      throw new MontantInvalide(pourcent);
    }
    return new Montant(Math.round((this.valeur * (100 - pourcent)) / 100));
  }

  egale(autre: Montant): boolean {
    return this.valeur === autre.valeur;
  }

  estNul(): boolean {
    return this.valeur === 0;
  }

  versChaine(): string {
    return `${this.valeur.toLocaleString('fr-FR')} FCFA`;
  }
}
