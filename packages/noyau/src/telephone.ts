import { TelephoneInvalide } from './erreurs';

/**
 * Numéro de téléphone camerounais normalisé, immuable.
 * Forme stockée : +2376XXXXXXXX (mobiles camerounais, 9 chiffres commençant par 6).
 */
export class Telephone {
  private constructor(readonly valeur: string) {
    Object.freeze(this);
  }

  static creer(brut: string): Telephone {
    const nettoye = (brut ?? '').replace(/[\s().-]/g, '');
    let national = nettoye.replace(/^\+?237/, '');
    if (national.length === 12 && national.startsWith('237')) {
      national = national.slice(3);
    }
    if (national.startsWith('0')) {
      national = national.slice(1);
    }
    if (!/^6\d{8}$/.test(national)) {
      throw new TelephoneInvalide(brut);
    }
    return new Telephone(`+237${national}`);
  }

  /** Forme masquée pour les journaux et la supervision : +237 6xx xxx xx( x). */
  masquer(): string {
    const n = this.valeur.slice(4);
    return `+237 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6, 9)} ${n.slice(9)}`.trim();
  }

  egale(autre: Telephone): boolean {
    return this.valeur === autre.valeur;
  }
}
