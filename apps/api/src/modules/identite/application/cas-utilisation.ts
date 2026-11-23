import {
  CompteInactif,
  IdentifiantsInvalides,
  Introuvable,
  OtpInvalide,
  Position,
  QuartierNonDesservi,
  Telephone,
  nouvelIdentifiant,
} from '@ecocollecte/noyau';
import { Collecteur, Domicile, Menage } from '../domaine/entites';
import type { PreferenceNotification, Utilisateur } from '../domaine/entites';
import type {
  DepotDomiciles,
  EcritureUtilisateurs,
  LectureUtilisateurs,
  ResolveurQuartiers,
  ServiceHachage,
  ServiceJetons,
  ServiceOtp,
} from '../domaine/ports';

/* ---------------------------------------------------------------------------
 * UC-01 à UC-03 — création de compte, vérification OTP, connexion,
 * rafraîchissement, réinitialisation, profil et domiciles.
 * Chaque cas d'utilisation se teste sans base ni réseau : les ports sont doublés.
 * ------------------------------------------------------------------------- */

/** UC-01 (partie 1) — créer son compte ; le compte reste en attente jusqu'à l'OTP. */
export class CreerCompte {
  constructor(
    private readonly utilisateurs: EcritureUtilisateurs,
    private readonly lecture: LectureUtilisateurs,
    private readonly hachage: ServiceHachage,
    private readonly otp: ServiceOtp,
  ) {}

  async executer(donnees: {
    nom: string;
    telephone: string;
    motDePasse: string;
    role: 'MENAGE' | 'COLLECTEUR';
  }) {
    const telephone = Telephone.creer(donnees.telephone);
    const existant = await this.lecture.parTelephone(telephone);
    if (existant) {
      throw new IdentifiantsInvalides();
    }
    const motDePasseHache = await this.hachage.hacher(donnees.motDePasse);
    const id = nouvelIdentifiant(donnees.role === 'MENAGE' ? 'men' : 'col');
    const utilisateur: Utilisateur =
      donnees.role === 'MENAGE'
        ? new Menage(id, donnees.nom, telephone, motDePasseHache, 'EN_ATTENTE', new Date(), 'SMS')
        : new Collecteur(
            id,
            donnees.nom,
            telephone,
            motDePasseHache,
            'EN_ATTENTE',
            new Date(),
            false,
            8,
            0,
            '',
          );
    await this.utilisateurs.creer(utilisateur);
    await this.otp.genererEtEnvoyer(telephone);
    return {
      utilisateurId: id,
      telephone: telephone.valeur,
      codeOtpDemo: this.otp.codeEnClairSiDemo(telephone) ?? undefined,
    };
  }
}

/** UC-01 (partie 2) — vérifier l'OTP : active le compte. */
export class VerifierOtp {
  constructor(
    private readonly lecture: LectureUtilisateurs,
    private readonly utilisateurs: EcritureUtilisateurs,
    private readonly otp: ServiceOtp,
  ) {}

  async executer(telephoneBrut: string, code: string): Promise<{ verifie: boolean }> {
    const telephone = Telephone.creer(telephoneBrut);
    const conforme = await this.otp.verifier(telephone, code);
    if (!conforme) {
      throw new OtpInvalide();
    }
    const utilisateur = await this.lecture.parTelephone(telephone);
    if (!utilisateur) {
      throw new Introuvable('Utilisateur');
    }
    utilisateur.activer();
    await this.utilisateurs.enregistrer(utilisateur);
    return { verifie: true };
  }
}

/** UC-02 — s'authentifier, pour les quatre rôles. */
export class Connecter {
  constructor(
    private readonly lecture: LectureUtilisateurs,
    private readonly hachage: ServiceHachage,
    private readonly jetons: ServiceJetons,
  ) {}

  async executer(telephoneBrut: string, motDePasse: string) {
    const telephone = Telephone.creer(telephoneBrut);
    const utilisateur = await this.lecture.parTelephone(telephone);
    if (!utilisateur) {
      throw new IdentifiantsInvalides();
    }
    const conforme = await this.hachage.verifier(motDePasse, utilisateur.lireEmpreinte());
    if (!conforme) {
      throw new IdentifiantsInvalides();
    }
    if (!utilisateur.peutSeConnecter()) {
      throw new CompteInactif(utilisateur.lireStatut());
    }
    return this.jetons.emettre({
      id: utilisateur.id,
      role: utilisateur.role,
      telephone: telephone.valeur,
      nom: utilisateur.lireNom(),
    });
  }
}

/** Renouveler les jetons à partir du jeton de rafraîchissement. */
export class RafraichirJetons {
  constructor(private readonly jetons: ServiceJetons) {}

  executer(rafraichissement: string) {
    const paire = this.jetons.renouveler(rafraichissement);
    if (!paire) {
      throw new IdentifiantsInvalides();
    }
    return paire;
  }
}

/** Réinitialiser son mot de passe après réception d'un OTP. */
export class ReinitialiserMotDePasse {
  constructor(
    private readonly lecture: LectureUtilisateurs,
    private readonly utilisateurs: EcritureUtilisateurs,
    private readonly hachage: ServiceHachage,
    private readonly otp: ServiceOtp,
  ) {}

  async executer(telephoneBrut: string, code: string, nouveauMotDePasse: string) {
    const telephone = Telephone.creer(telephoneBrut);
    if (!(await this.otp.verifier(telephone, code))) {
      throw new OtpInvalide();
    }
    const utilisateur = await this.lecture.parTelephone(telephone);
    if (!utilisateur) {
      throw new Introuvable('Utilisateur');
    }
    utilisateur.remplacerMotDePasse(await this.hachage.hacher(nouveauMotDePasse));
    utilisateur.activer();
    await this.utilisateurs.enregistrer(utilisateur);
    return { reinitialise: true };
  }
}

/** UC-01 (partie 3) — enregistrer son domicile : position, repère, quartier ouvert. */
export class AjouterDomicile {
  constructor(
    private readonly domiciles: DepotDomiciles,
    private readonly lecture: LectureUtilisateurs,
    private readonly quartiers: ResolveurQuartiers,
  ) {}

  async executer(
    menageId: string,
    donnees: {
      position: { latitude: number; longitude: number; precision: number };
      repereAcces: string;
      confirmePrecisionFaible?: boolean;
    },
  ): Promise<Domicile> {
    const menage = await this.lecture.parId(menageId);
    if (!menage || menage.role !== 'MENAGE') {
      throw new Introuvable('Ménage');
    }
    const position = Position.creer(
      donnees.position.latitude,
      donnees.position.longitude,
      donnees.position.precision,
      { confirmePrecisionFaible: donnees.confirmePrecisionFaible },
    );
    const quartier = await this.quartiers.quartierOuvertContenant(position);
    if (!quartier) {
      throw new QuartierNonDesservi({
        latitude: position.latitude,
        longitude: position.longitude,
      });
    }
    const domicile = Domicile.creer(
      nouvelIdentifiant('dom'),
      menageId,
      position,
      donnees.repereAcces,
      quartier.id,
    );
    await this.domiciles.enregistrer(domicile);
    return domicile;
  }
}

/** UC-03 — consulter son profil (ménage : préférences et domiciles). */
export class ConsulterProfil {
  constructor(
    private readonly lecture: LectureUtilisateurs,
    private readonly domiciles: DepotDomiciles,
  ) {}

  async executer(utilisateurId: string) {
    const utilisateur = await this.lecture.parId(utilisateurId);
    if (!utilisateur) {
      throw new Introuvable('Utilisateur');
    }
    if (utilisateur.role !== 'MENAGE') {
      return { utilisateur, domiciles: [] as Domicile[] };
    }
    const domiciles = await this.domiciles.parMenage(utilisateurId);
    return { utilisateur, domiciles };
  }
}

/** UC-03 — mettre à jour son profil et ses préférences. */
export class MettreAJourProfil {
  constructor(
    private readonly lecture: LectureUtilisateurs,
    private readonly utilisateurs: EcritureUtilisateurs,
  ) {}

  async executer(
    utilisateurId: string,
    modifications: { nom?: string; prefNotification?: PreferenceNotification },
  ) {
    const utilisateur = await this.lecture.parId(utilisateurId);
    if (!utilisateur) {
      throw new Introuvable('Utilisateur');
    }
    if (modifications.nom) {
      utilisateur.renommer(modifications.nom);
    }
    if (modifications.prefNotification && utilisateur instanceof Menage) {
      utilisateur.changerPreference(modifications.prefNotification);
    }
    await this.utilisateurs.enregistrer(utilisateur);
    return utilisateur;
  }
}
