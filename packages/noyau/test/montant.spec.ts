import { Montant } from '../src/montant';
import { MontantInvalide } from '../src/erreurs';

describe('Montant', () => {
  it('accepte un entier positif et refuse le négatif ou non entier', () => {
    expect(Montant.creer(1500).valeur).toBe(1500);
    expect(() => Montant.creer(-100)).toThrow(MontantInvalide);
    expect(() => Montant.creer(12.5)).toThrow(MontantInvalide);
    expect(Montant.creer(0).valeur).toBe(0);
  });

  it('porte les opérations d’addition, de soustraction et de remise', () => {
    const total = Montant.creer(1000).ajouter(Montant.creer(500));
    expect(total.valeur).toBe(1500);
    expect(Montant.creer(2000).soustraire(Montant.creer(1500)).valeur).toBe(500);
    expect(() => Montant.creer(100).soustraire(Montant.creer(200))).toThrow(MontantInvalide);
    expect(Montant.creer(1000).appliquerRemise(10).valeur).toBe(900);
  });

  it('formate le montant en francs CFA', () => {
    expect(Montant.creer(1500).versChaine()).toContain('FCFA');
  });
});
