import {
  CompteInactif,
  HorlogeFixe,
  IdentifiantsInvalides,
  OtpInvalide,
  Position,
  QuartierNonDesservi,
  Telephone,
} from '@ecocollecte/noyau';
import { Menage } from './domaine/entites';
import type { Domicile, Utilisateur } from './domaine/entites';
import type {
  DepotDomiciles,
  EcritureUtilisateurs,
  LectureUtilisateurs,
  ResolveurQuartiers,
  ServiceHachage,
  ServiceOtp,
} from './domaine/ports';
import {
  AjouterDomicile,
  Connecter,
  CreerCompte,
  MettreAJourProfil,
  VerifierOtp,
} from './application/cas-utilisation';
import { HachageScrypt, ServiceOtpSimule, ServiceJetonsHmac } from './infrastructure/services';

/* ------------------------------- doublures ------------------------------- */

class DepotUtilisateursMemoire implements LectureUtilisateurs, EcritureUtilisateurs {
  entites = new Map<string, Utilisateur>();

  async parTelephone(telephone: Telephone) {
    return [...this.entites.values()].find((u) => u.telephone.egale(telephone)) ?? null;
  }
  async parId(id: string) {
    return this.entites.get(id) ?? null;
  }
  async listerParRole(role: Utilisateur['role']) {
    return [...this.entites.values()].filter((u) => u.role === role);
  }
  async creer(utilisateur: Utilisateur) {
    this.entites.set(utilisateur.id, utilisateur);
  }
  async enregistrer(utilisateur: Utilisateur) {
    this.entites.set(utilisateur.id, utilisateur);
  }
}

class DepotDomicilesMemoire implements DepotDomiciles {
  lignes: Domicile[] = [];
  async enregistrer(domicile: Domicile) {
    this.lignes = [...this.lignes.filter((d) => d.id !== domicile.id), domicile];
  }
  async parMenage(menageId: string) {
    return this.lignes.filter((d) => d.menageId === menageId);
  }
  async parId(id: string) {
    return this.lignes.find((d) => d.id === id) ?? null;
  }
}

class ResolveurQuartiersMemoire implements ResolveurQuartiers {
  constructor(private quartiers: Array<{ id: string; nom: string; ouvert: boolean }>) {}
  async quartierContenant(position: Position) {
    return this.quartiers.find((q) => q.ouvert) ?? null;
  }
  async quartierOuvertContenant(position: Position) {
    return this.quartiers.find((q) => q.ouvert) ?? null;
  }
  async nomDuQuartier(quartierId: string) {
    return this.quartiers.find((q) => q.id === quartierId)?.nom ?? null;
  }
}

class HachageSimple implements ServiceHachage {
  async hacher(motDePasse: string) {
    return `hache(${motDePasse})`;
  }
  async verifier(motDePasse: string, empreinte: string) {
    return empreinte === `hache(${motDePasse})`;
  }
}

class OtpMemoire implements ServiceOtp {
  code = '123456';
  envoyes: string[] = [];
  async genererEtEnvoyer(telephone: Telephone) {
    this.envoyes.push(telephone.valeur);
  }
  async verifier(_telephone: Telephone, code: string) {
    return code === this.code;
  }
  codeEnClairSiDemo(_telephone: Telephone) {
    return this.code;
  }
  listerRecents() {
    return [{ telephone: '+237690123456', code: this.code, emisLe: new Date(), consomme: false }];
  }
}

/* --------------------------------- tests --------------------------------- */

describe('Module Identité — UC-01 à UC-03', () => {
  const quartiers = [
    { id: 'qua_biyem', nom: 'Biyem-Assi', ouvert: true },
    { id: 'qua_melen', nom: 'Melen', ouvert: false },
  ];

  it('UC-01 : crée un compte en attente puis l’active par OTP', async () => {
    const utilisateurs = new DepotUtilisateursMemoire();
    const otp = new OtpMemoire();
    const creerCompte = new CreerCompte(utilisateurs, utilisateurs, new HachageSimple(), otp);

    const resultat = await creerCompte.executer({
      nom: 'Ngo Mballa',
      telephone: '690123456',
      motDePasse: 'secret123',
      role: 'MENAGE',
    });
    const compte = await utilisateurs.parId(resultat.utilisateurId);
    expect(compte?.lireStatut()).toBe('EN_ATTENTE');
    expect(otp.envoyes).toContain('+237690123456');
    expect(resultat.codeOtpDemo).toBe('123456');

    const verifier = new VerifierOtp(utilisateurs, utilisateurs, otp);
    await expect(verifier.executer('690123456', '000000')).rejects.toThrow(OtpInvalide);
    await verifier.executer('690123456', '123456');
    expect(compte?.lireStatut()).toBe('ACTIF');
  });

  it('UC-02 : connecte un compte actif et refuse un compte inactif', async () => {
    const utilisateurs = new DepotUtilisateursMemoire();
    const menage = new Menage(
      'men_1',
      'Ndongo',
      Telephone.creer('691234567'),
      'hache(secret123)',
      'EN_ATTENTE',
      new Date(),
      'SMS',
    );
    await utilisateurs.creer(menage);
    const jetons = new ServiceJetonsHmac('secret-tests');
    const connecter = new Connecter(utilisateurs, new HachageSimple(), jetons);

    await expect(connecter.executer('691234567', 'secret123')).rejects.toThrow(CompteInactif);
    menage.activer();
    await utilisateurs.enregistrer(menage);
    const paire = await connecter.executer('691234567', 'secret123');
    expect(paire.identite.role).toBe('MENAGE');
    expect(jetons.verifierJeton(paire.jeton)?.id).toBe('men_1');
    const renouvelee = jetons.renouveler(paire.rafraichissement);
    expect(renouvelee?.identite.id).toBe('men_1');
    await expect(connecter.executer('691234567', 'mauvais')).rejects.toThrow(IdentifiantsInvalides);
    expect(jetons.verifierJeton('corps.empreinte')).toBeNull();
  });

  it('UC-01 : enregistre un domicile dans un quartier ouvert, refuse sinon', async () => {
    const utilisateurs = new DepotUtilisateursMemoire();
    const menage = new Menage(
      'men_2',
      'Essomba',
      Telephone.creer('692345678'),
      'hache(secret123)',
      'ACTIF',
      new Date(),
      'SMS',
    );
    await utilisateurs.creer(menage);
    const domiciles = new DepotDomicilesMemoire();
    const ajouter = new AjouterDomicile(
      domiciles,
      utilisateurs,
      new ResolveurQuartiersMemoire(quartiers),
    );

    const domicile = await ajouter.executer('men_2', {
      position: { latitude: 3.848, longitude: 11.502, precision: 12 },
      repereAcces: 'Porte bleue après la boutique',
    });
    expect(domicile.lireQuartierId()).toBe('qua_biyem');
    expect((await domiciles.parMenage('men_2')).length).toBe(1);

    const resolveurFerme = new ResolveurQuartiersMemoire([
      { id: 'qua_melen', nom: 'Melen', ouvert: false },
    ]);
    const ajouterFerme = new AjouterDomicile(domiciles, utilisateurs, resolveurFerme);
    await expect(
      ajouterFerme.executer('men_2', {
        position: { latitude: 3.87, longitude: 11.51, precision: 10 },
        repereAcces: 'Maison en dur',
      }),
    ).rejects.toThrow(QuartierNonDesservi);
  });

  it('UC-03 : met à jour le profil et les préférences du ménage', async () => {
    const utilisateurs = new DepotUtilisateursMemoire();
    const menage = new Menage(
      'men_3',
      'Fouda',
      Telephone.creer('693456789'),
      'hache(secret123)',
      'ACTIF',
      new Date(),
      'SMS',
    );
    await utilisateurs.creer(menage);
    const mettreAJour = new MettreAJourProfil(utilisateurs, utilisateurs);

    const modifie = await mettreAJour.executer('men_3', {
      nom: 'Fouda Épouse',
      prefNotification: 'PUSH',
    });
    expect(modifie.lireNom()).toBe('Fouda Épouse');
    expect((modifie as Menage).lirePreference()).toBe('PUSH');
  });

  it('services : scrypt et OTP simulé se comportent comme en production', async () => {
    const hachage = new HachageScrypt();
    const empreinte = await hachage.hacher('secret123');
    expect(await hachage.verifier('secret123', empreinte)).toBe(true);
    expect(await hachage.verifier('autre', empreinte)).toBe(false);

    const otp = new ServiceOtpSimule(true);
    const telephone = Telephone.creer('690111222');
    await otp.genererEtEnvoyer(telephone);
    const code = otp.codeEnClairSiDemo(telephone);
    expect(code).toMatch(/^\d{6}$/);
    expect(await otp.verifier(telephone, code as string)).toBe(true);
    expect(await otp.verifier(telephone, code as string)).toBe(false); // consommé
    expect(otp.listerRecents().length).toBe(1);
  });
});
