import {
  BusEvenementsEnMemoire,
  evenement,
  TypesEvenement,
} from '../src/bus-evenements';
import { nouvelIdentifiant } from '../src/identifiants';

describe('BusEvenementsEnMemoire', () => {
  it('distribue un événement aux abonnés du type concerné uniquement', async () => {
    const bus = new BusEvenementsEnMemoire();
    const recus: string[] = [];
    bus.abonner(TypesEvenement.COLLECTE_CONFIRMEE, (e) => {
      recus.push(String(e.donnees.id));
    });
    bus.abonner(TypesEvenement.PAIEMENT_CONFIRME, () => {
      recus.push('ne-doit-pas-arriver');
    });

    await bus.publier(evenement(TypesEvenement.COLLECTE_CONFIRMEE, { id: 'dem_1' }));
    expect(recus).toEqual(['dem_1']);
  });

  it('isole les erreurs d’un écouteur et poursuit la distribution', async () => {
    const bus = new BusEvenementsEnMemoire();
    const appels: string[] = [];
    bus.abonner(TypesEvenement.DEMANDE_CREEE, () => {
      throw new Error('panne écouteur');
    });
    bus.abonner(TypesEvenement.DEMANDE_CREEE, () => {
      appels.push('second');
    });
    await expect(
      bus.publier(evenement(TypesEvenement.DEMANDE_CREEE, {})),
    ).resolves.toBeUndefined();
    expect(appels).toEqual(['second']);
  });

  it('permet de se désabonner', async () => {
    const bus = new BusEvenementsEnMemoire();
    const appels: number[] = [];
    const desabonner = bus.abonner(TypesEvenement.PASSAGE_PUBLIE, () => {
      appels.push(1);
    });
    desabonner();
    await bus.publier(evenement(TypesEvenement.PASSAGE_PUBLIE, {}));
    expect(appels).toEqual([]);
  });
});

describe('identifiants', () => {
  it('génère des identifiants uniques préfixés', () => {
    const a = nouvelIdentifiant('dem');
    const b = nouvelIdentifiant('dem');
    expect(a.startsWith('dem_')).toBe(true);
    expect(a).not.toBe(b);
  });
});
