import { Telephone } from '../src/telephone';
import { TelephoneInvalide } from '../src/erreurs';

describe('Telephone', () => {
  it('normalise les formats camerounais usuels vers +2376XXXXXXXX', () => {
    expect(Telephone.creer('690123456').valeur).toBe('+237690123456');
    expect(Telephone.creer('+237 690 123 456').valeur).toBe('+237690123456');
    expect(Telephone.creer('237690123456').valeur).toBe('+237690123456');
    expect(Telephone.creer('0690123456').valeur).toBe('+237690123456');
  });

  it('refuse un numéro non camerounais ou trop court', () => {
    expect(() => Telephone.creer('770123456')).toThrow(TelephoneInvalide);
    expect(() => Telephone.creer('69012345')).toThrow(TelephoneInvalide);
    expect(() => Telephone.creer('0102030405')).toThrow(TelephoneInvalide);
    expect(() => Telephone.creer('')).toThrow(TelephoneInvalide);
  });

  it('fournit une forme masquée pour les journaux', () => {
    expect(Telephone.creer('690123456').masquer()).toContain('+237 690');
  });
});
