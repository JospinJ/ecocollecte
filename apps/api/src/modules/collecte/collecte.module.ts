import { Module } from '@nestjs/common';
import { PARAMETRES_DEFAUT } from '@ecocollecte/noyau';
import { CommunsModule } from '../../commun/communs.module';
import { PrismaModule } from '../../commun/prisma.module';
import { BUS_EVENEMENTS, HORLOGE } from '../../commun/bus';
import { GardeJeton } from '../../commun/garde';
import { GeolocalisationModule } from '../../transverses/geolocalisation/geolocalisation.module';
import { NotificationModule } from '../../transverses/notification/notification.module';
import { DemandeModule } from '../demande/demande.module';
import { ECRITURE_DEMANDES, LECTURE_DEMANDES } from '../demande/domaine/ports';
import { IdentiteModule } from '../identite/identite.module';
import { SERVICE_JETONS } from '../identite/domaine/ports';
import {
  COMPTEUR_DIFFICULTES,
  DEPOT_DIFFICULTES,
  DEPOT_EVALUATIONS,
  ECRITURE_COLLECTES,
  GESTION_DISPONIBILITE,
  LECTURE_COLLECTES,
  LECTURE_DOMICILES_COLLECTE,
  LECTURE_MISSIONS,
  MANIPULATION_DEMANDES,
} from './domaine/ports';
import {
  AccepterMission,
  BasculerDisponibilite,
  ConsulterMissions,
  ConsulterPerformances,
  EnregistrerCollecte,
  EvaluerCollecte,
  RefuserMission,
  SignalerDifficulte,
} from './application/cas-utilisation';
import {
  AdaptateurDemandesCollecte,
  AdaptateurDisponibilite,
  AdaptateurDomicilesCollecte,
  AdaptateurMissions,
  DepotCollectesPrisma,
  DepotDifficultesPrisma,
  DepotEvaluationsPrisma,
} from './infrastructure/depots-prisma';
import {
  ControleurCollecteurs,
  ControleurEvaluations,
  ControleurMissions,
} from './presentation/controleurs';
import type { BusEvenements, Horloge } from '@ecocollecte/noyau';

/**
 * Module Collecte terrain (M-COL) — UC-12 à UC-15.
 * Les opérations issues du terrain arrivent ici, par HTTP direct ou par le
 * lot de synchronisation (idempotence règle 12, horodatage terrain règle 13).
 */
@Module({
  imports: [CommunsModule, PrismaModule, GeolocalisationModule, NotificationModule, DemandeModule, IdentiteModule],
  controllers: [ControleurCollecteurs, ControleurMissions, ControleurEvaluations],
  providers: [
    DepotCollectesPrisma,
    DepotDifficultesPrisma,
    DepotEvaluationsPrisma,
    {
      provide: AdaptateurDemandesCollecte,
      useFactory: (lecture, ecriture) => new AdaptateurDemandesCollecte(lecture, ecriture),
      inject: [LECTURE_DEMANDES, ECRITURE_DEMANDES],
    },
    AdaptateurMissions,
    AdaptateurDisponibilite,
    AdaptateurDomicilesCollecte,
    { provide: ECRITURE_COLLECTES, useExisting: DepotCollectesPrisma },
    { provide: LECTURE_COLLECTES, useExisting: DepotCollectesPrisma },
    { provide: DEPOT_DIFFICULTES, useExisting: DepotDifficultesPrisma },
    { provide: COMPTEUR_DIFFICULTES, useExisting: DepotDifficultesPrisma },
    { provide: DEPOT_EVALUATIONS, useExisting: DepotEvaluationsPrisma },
    { provide: MANIPULATION_DEMANDES, useExisting: AdaptateurDemandesCollecte },
    { provide: LECTURE_MISSIONS, useExisting: AdaptateurMissions },
    { provide: GESTION_DISPONIBILITE, useExisting: AdaptateurDisponibilite },
    { provide: LECTURE_DOMICILES_COLLECTE, useExisting: AdaptateurDomicilesCollecte },

    {
      provide: BasculerDisponibilite,
      useFactory: (gestion) => new BasculerDisponibilite(gestion),
      inject: [GESTION_DISPONIBILITE],
    },
    {
      provide: ConsulterMissions,
      useFactory: (missions) => new ConsulterMissions(missions),
      inject: [LECTURE_MISSIONS],
    },
    {
      provide: AccepterMission,
      useFactory: (demandes, bus: BusEvenements) => new AccepterMission(demandes, bus),
      inject: [MANIPULATION_DEMANDES, BUS_EVENEMENTS],
    },
    { provide: RefuserMission, useClass: RefuserMission },
    {
      provide: EnregistrerCollecte,
      useFactory: (demandes, domiciles, collectes, bus: BusEvenements, horloge: Horloge) =>
        new EnregistrerCollecte(
          demandes,
          domiciles,
          collectes,
          bus,
          horloge,
          PARAMETRES_DEFAUT.RAYON_VERIFICATION_COLLECTE_METRES,
        ),
      inject: [MANIPULATION_DEMANDES, LECTURE_DOMICILES_COLLECTE, ECRITURE_COLLECTES, BUS_EVENEMENTS, HORLOGE],
    },
    {
      provide: SignalerDifficulte,
      useFactory: (demandes, difficultes, compteur, bus: BusEvenements, horloge: Horloge) =>
        new SignalerDifficulte(
          demandes,
          difficultes,
          compteur,
          bus,
          horloge,
          PARAMETRES_DEFAUT.SEUIL_DIFFICULTES_REPETEES,
        ),
      inject: [MANIPULATION_DEMANDES, DEPOT_DIFFICULTES, COMPTEUR_DIFFICULTES, BUS_EVENEMENTS, HORLOGE],
    },
    {
      provide: EvaluerCollecte,
      useFactory: (collectes, evaluations, horloge: Horloge) =>
        new EvaluerCollecte(
          collectes,
          evaluations,
          horloge,
          PARAMETRES_DEFAUT.DELAI_IRREVERSIBILITE_HEURES,
        ),
      inject: [LECTURE_COLLECTES, DEPOT_EVALUATIONS, HORLOGE],
    },
    {
      provide: ConsulterPerformances,
      useFactory: (collectes, horloge: Horloge) => new ConsulterPerformances(collectes, horloge),
      inject: [LECTURE_COLLECTES, HORLOGE],
    },

    { provide: GardeJeton, useFactory: (jetons) => new GardeJeton(jetons), inject: [SERVICE_JETONS] },
  ],
  exports: [EnregistrerCollecte, SignalerDifficulte, BasculerDisponibilite, LECTURE_COLLECTES, DEPOT_DIFFICULTES],
})
export class CollecteModule {}
