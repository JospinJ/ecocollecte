import { ReferenceInvalide } from './erreurs';

/**
 * Référence externe d'une transaction, immuable, conservée telle que l'opérateur
 * de paiement l'a délivrée. Aucune normalisation : on ne modifie jamais ce que
 * le fournisseur a écrit.
 */
export class Reference {
  private constructor(readonly valeur: string) {
    Object.freeze(this);
  }

  static creer(valeur: string): Reference {
    const propre = (valeur ?? '').trim();
    if (!propre || propre.length > 64) {
      throw new ReferenceInvalide(valeur);
    }
    return new Reference(propre);
  }

  egale(autre: Reference): boolean {
    return this.valeur === autre.valeur;
  }
}
