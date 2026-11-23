import { Module } from '@nestjs/common';
import { PrismaModule } from '../../commun/prisma.module';
import { GardeJeton } from '../../commun/garde';
import { GeolocalisationModule } from '../../transverses/geolocalisation/geolocalisation.module';
import { PaiementModule } from '../paiement/paiement.module';
import { DepotDomicilesPrisma, DepotUtilisateursPrisma, AdaptateurQuartiersIdentite } from './infrastructure/depots-prisma';
import { HachageScrypt, ServiceJetonsHmac, ServiceOtpSimule } from './infrastructure/services';
import {
  AjouterDomicile,
  Connecter,
  ConsulterProfil,
  CreerCompte,
  MettreAJourProfil,
  RafraichirJetons,
  ReinitialiserMotDePasse,
  VerifierOtp,
} from './application/cas-utilisation';
import {
  DEPOT_DOMICILES,
  ECRITURE_UTILISATEURS,
  LECTURE_UTILISATEURS,
  RESOLVEUR_QUARTIERS,
  SERVICE_HACHAGE,
  SERVICE_JETONS,
  SERVICE_OTP,
} from './domaine/ports';
import { ControleurAuthentification, ControleurMenages } from './presentation/controleurs';

/**
 * Module Identité et accès (M-IDE) — UC-01 à UC-03.
 * Assemblage unique des dépendances : tout se câble ici, nulle part ailleurs.
 */
@Module({
  imports: [PrismaModule, GeolocalisationModule, PaiementModule],
  controllers: [ControleurAuthentification, ControleurMenages],
  providers: [
    DepotUtilisateursPrisma,
    DepotDomicilesPrisma,
    AdaptateurQuartiersIdentite,
    { provide: LECTURE_UTILISATEURS, useExisting: DepotUtilisateursPrisma },
    { provide: ECRITURE_UTILISATEURS, useExisting: DepotUtilisateursPrisma },
    { provide: DEPOT_DOMICILES, useExisting: DepotDomicilesPrisma },
    { provide: SERVICE_HACHAGE, useClass: HachageScrypt },
    {
      provide: SERVICE_OTP,
      useFactory: () => new ServiceOtpSimule(process.env.MODE_DEMO !== 'false'),
    },
    {
      provide: SERVICE_JETONS,
      useFactory: () =>
        new ServiceJetonsHmac(process.env.JWT_SECRET ?? 'dev-secret-a-remplacer-absolument'),
    },
    { provide: RESOLVEUR_QUARTIERS, useExisting: AdaptateurQuartiersIdentite },
    {
      provide: CreerCompte,
      useFactory: (ecriture, lecture, hachage, otp) => new CreerCompte(ecriture, lecture, hachage, otp),
      inject: [ECRITURE_UTILISATEURS, LECTURE_UTILISATEURS, SERVICE_HACHAGE, SERVICE_OTP],
    },
    {
      provide: VerifierOtp,
      useFactory: (lecture, ecriture, otp) => new VerifierOtp(lecture, ecriture, otp),
      inject: [LECTURE_UTILISATEURS, ECRITURE_UTILISATEURS, SERVICE_OTP],
    },
    {
      provide: Connecter,
      useFactory: (lecture, hachage, jetons) => new Connecter(lecture, hachage, jetons),
      inject: [LECTURE_UTILISATEURS, SERVICE_HACHAGE, SERVICE_JETONS],
    },
    {
      provide: RafraichirJetons,
      useFactory: (jetons) => new RafraichirJetons(jetons),
      inject: [SERVICE_JETONS],
    },
    {
      provide: ReinitialiserMotDePasse,
      useFactory: (lecture, ecriture, hachage, otp) =>
        new ReinitialiserMotDePasse(lecture, ecriture, hachage, otp),
      inject: [LECTURE_UTILISATEURS, ECRITURE_UTILISATEURS, SERVICE_HACHAGE, SERVICE_OTP],
    },
    {
      provide: ConsulterProfil,
      useFactory: (lecture, domiciles) => new ConsulterProfil(lecture, domiciles),
      inject: [LECTURE_UTILISATEURS, DEPOT_DOMICILES],
    },
    {
      provide: MettreAJourProfil,
      useFactory: (lecture, ecriture) => new MettreAJourProfil(lecture, ecriture),
      inject: [LECTURE_UTILISATEURS, ECRITURE_UTILISATEURS],
    },
    {
      provide: AjouterDomicile,
      useFactory: (domiciles, lecture, quartiers) => new AjouterDomicile(domiciles, lecture, quartiers),
      inject: [DEPOT_DOMICILES, LECTURE_UTILISATEURS, RESOLVEUR_QUARTIERS],
    },
    GardeJeton,
  ],
  exports: [
    LECTURE_UTILISATEURS,
    ECRITURE_UTILISATEURS,
    DEPOT_DOMICILES,
    SERVICE_HACHAGE,
    SERVICE_JETONS,
    SERVICE_OTP,
  ],
})
export class IdentiteModule {}
