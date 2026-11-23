import { Body, Controller, Get, Inject, Patch, Post, UseGuards } from '@nestjs/common';
import { AccesRefuse, Telephone } from '@ecocollecte/noyau';
import {
  ConnexionSchema,
  CreationDomicileSchema,
  InscriptionSchema,
  MiseAJourProfilSchema,
  RafraichissementSchema,
  ReinitialisationMotDePasseSchema,
  VerificationOtpSchema,
} from '@ecocollecte/contrats';
import type { DomicileDTO, ProfilMenageDTO, ReponseAuthDTO, UtilisateurDTO } from '@ecocollecte/contrats';
import { valider } from '../../../commun/valider';
import { GardeJeton, UtilisateurCourant } from '../../../commun/garde';
import {
  AjouterDomicile,
  Connecter,
  ConsulterProfil,
  CreerCompte,
  MettreAJourProfil,
  RafraichirJetons,
  ReinitialiserMotDePasse,
  VerifierOtp,
} from '../application/cas-utilisation';
import type { Menage } from '../domaine/entites';
import { RESOLVEUR_QUARTIERS } from '../domaine/ports';
import { LECTURE_COMPTE_POINTS } from '../../paiement/domaine/ports';
import type { LectureComptePoints } from '../../paiement/domaine/ports';
import type { PaireJetons, ResolveurQuartiers } from '../domaine/ports';

/** Paire de jetons du domaine -> ReponseAuthDTO (forme à plat du contrat partagé). */
function versReponseAuth(paire: PaireJetons): ReponseAuthDTO {
  return {
    jeton: paire.jeton,
    rafraichissement: paire.rafraichissement,
    role: paire.identite.role,
    utilisateurId: paire.identite.id,
    telephone: paire.identite.telephone,
    nom: paire.identite.nom,
  };
}

/* ---------------------------------------------------------------------------
 * Contrôleurs du module Identité : UC-01 à UC-03.
 * La couche présentation valide (Zod partagé), appelle les cas d'utilisation
 * et traduit les résultats en contrats — aucun calcul métier ici.
 * ------------------------------------------------------------------------- */

@Controller('auth')
export class ControleurAuthentification {
  constructor(
    private readonly creerCompte: CreerCompte,
    private readonly verifierOtp: VerifierOtp,
    private readonly connecter: Connecter,
    private readonly rafraichirJetons: RafraichirJetons,
    private readonly reinitialiserMotDePasse: ReinitialiserMotDePasse,
  ) {}

  /** POST /auth/inscription — UC-01. */
  @Post('inscription')
  async inscription(@Body() corps: unknown) {
    const donnees = valider(InscriptionSchema, corps);
    return { donnees: await this.creerCompte.executer(donnees) };
  }

  /** POST /auth/otp/verifier — UC-01. */
  @Post('otp/verifier')
  async otpVerifier(@Body() corps: unknown) {
    const donnees = valider(VerificationOtpSchema, corps);
    return { donnees: await this.verifierOtp.executer(donnees.telephone, donnees.code) };
  }

  /** POST /auth/connexion — UC-02. */
  @Post('connexion')
  async connexion(@Body() corps: unknown) {
    const donnees = valider(ConnexionSchema, corps);
    return { donnees: versReponseAuth(await this.connecter.executer(donnees.telephone, donnees.motDePasse)) };
  }

  /** POST /auth/rafraichir. */
  @Post('rafraichir')
  async rafraichir(@Body() corps: unknown) {
    const donnees = valider(RafraichissementSchema, corps);
    return { donnees: versReponseAuth(this.rafraichirJetons.executer(donnees.rafraichissement)) };
  }

  /** POST /auth/mot-de-passe/reinitialiser. */
  @Post('mot-de-passe/reinitialiser')
  async reinitialiser(@Body() corps: unknown) {
    const donnees = valider(ReinitialisationMotDePasseSchema, corps);
    return {
      donnees: await this.reinitialiserMotDePasse.executer(
        donnees.telephone,
        donnees.code,
        donnees.motDePasse,
      ),
    };
  }
}

@Controller('menages')
@UseGuards(GardeJeton)
export class ControleurMenages {
  constructor(
    private readonly consulterProfil: ConsulterProfil,
    private readonly mettreAJourProfil: MettreAJourProfil,
    private readonly ajouterDomicile: AjouterDomicile,
    @Inject(RESOLVEUR_QUARTIERS) private readonly quartiers: ResolveurQuartiers,
    @Inject(LECTURE_COMPTE_POINTS) private readonly points: LectureComptePoints,
  ) {}

  /** GET /menages/moi — UC-03. */
  @Get('moi')
  async moi(@UtilisateurCourant() courant: { id: string; role: string }) {
    const { utilisateur, domiciles } = await this.consulterProfil.executer(courant.id);
    const base = versUtilisateurDTO(utilisateur);
    if (utilisateur.role !== 'MENAGE') {
      return { donnees: base };
    }
    const compte = await this.points.soldeDe(utilisateur.id);
    const profil: ProfilMenageDTO = {
      ...base,
      role: 'MENAGE',
      prefNotification: (utilisateur as Menage).lirePreference(),
      soldePoints: compte?.solde ?? 0,
      domiciles: await Promise.all(
        domiciles.map((d) =>
          versDomicileDTO(d, this.quartiers.nomDuQuartier(d.lireQuartierId())),
        ),
      ),
    };
    return { donnees: profil };
  }

  /** PATCH /menages/moi — UC-03. */
  @Patch('moi')
  async modifier(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    const donnees = valider(MiseAJourProfilSchema, corps);
    return {
      donnees: versUtilisateurDTO(await this.mettreAJourProfil.executer(courant.id, donnees)),
    };
  }

  /** POST /menages/moi/domiciles — UC-01 (localisation du domicile). */
  @Post('moi/domiciles')
  async creerDomicile(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    const donnees = valider(CreationDomicileSchema, corps);
    const domicile = await this.ajouterDomicile.executer(courant.id, donnees);
    return {
      donnees: await versDomicileDTO(
        domicile,
        this.quartiers.nomDuQuartier(domicile.lireQuartierId()),
      ),
    };
  }

  /** GET /menages/moi/domiciles — complément de consultation. */
  @Get('moi/domiciles')
  async domiciles(@UtilisateurCourant() courant: { id: string; role: string }) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    const { domiciles } = await this.consulterProfil.executer(courant.id);
    return {
      donnees: await Promise.all(
        domiciles.map((d) =>
          versDomicileDTO(d, this.quartiers.nomDuQuartier(d.lireQuartierId())),
        ),
      ),
    };
  }
}

function versUtilisateurDTO(utilisateur: {
  id: string;
  lireNom(): string;
  telephone: Telephone;
  role: string;
  lireStatut(): string;
  creeLe: Date;
}): UtilisateurDTO {
  return {
    id: utilisateur.id,
    nom: utilisateur.lireNom(),
    telephone: utilisateur.telephone.valeur,
    role: utilisateur.role as UtilisateurDTO['role'],
    statut: utilisateur.lireStatut() as UtilisateurDTO['statut'],
    creeLe: utilisateur.creeLe.toISOString(),
  };
}

async function versDomicileDTO(
  domicile: {
    id: string;
    menageId: string;
    lireQuartierId(): string;
    versDonnees(): {
      position: { latitude: number; longitude: number; precision: number };
      repereAcces: string;
      pointRemise?: { libelle: string; position: { latitude: number; longitude: number } } | null;
    };
  },
  nomQuartier: Promise<string | null>,
): Promise<DomicileDTO> {
  const donnees = domicile.versDonnees();
  return {
    id: domicile.id,
    menageId: domicile.menageId,
    position: donnees.position,
    repereAcces: donnees.repereAcces,
    pointRemise: donnees.pointRemise ?? undefined,
    quartierId: domicile.lireQuartierId(),
    quartierNom: (await nomQuartier) ?? '',
  };
}
