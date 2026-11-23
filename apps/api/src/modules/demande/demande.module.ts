import { Module } from '@nestjs/common';
import { PARAMETRES_DEFAUT } from '@ecocollecte/noyau';
import { CommunsModule } from '../../commun/communs.module';
import { PrismaModule } from '../../commun/prisma.module';
import { HORLOGE } from '../../commun/bus';
import { GardeJeton } from '../../commun/garde';
import { GeolocalisationModule } from '../../transverses/geolocalisation/geolocalisation.module';
import { NotificationModule } from '../../transverses/notification/notification.module';
import { SERVICE_NOTIFICATION } from '../../transverses/notification/domaine/ports';
import { SERVICE_GEOMETRIE } from '../../transverses/geolocalisation/domaine/ports';
import { IdentiteModule } from '../identite/identite.module';
import { SERVICE_JETONS } from '../identite/domaine/ports';
import { PaiementModule } from '../paiement/paiement.module';
import { SERVICE_TARIFICATION } from '../paiement/domaine/ports';
import {
  DEPOT_ABONNEMENTS,
  DEPOT_FORMULES,
  DEPOT_INSCRIPTIONS_PASSAGE,
  DEPOT_ZONES_DEMANDEES,
  ECRITURE_DEMANDES,
  LECTURE_COLLECTES_DEMANDE,
  LECTURE_DEMANDES,
  LECTURE_IMPAYES,
  LECTURE_PASSAGES_DEMANDE,
  LECTURE_QUARTIERS_DEMANDE,
  NOTIFICATEUR_DEMANDE,
} from './domaine/ports';
import {
  AnnulerDemande,
  ConfirmerAutomatiquement,
  ConfirmerDemande,
  ConsulterCalendrier,
  ConsulterDemande,
  ConsulterDemandes,
  ConsulterFormules,
  CreerDemande,
  DecrementerAbonnementSurConfirmation,
  DiffuserSurPaiementConfirme,
  ModifierAbonnement,
  RenouvelerAbonnement,
  ReporterDemande,
  SInscrirePassage,
  SouscrireAbonnement,
} from './application/cas-utilisation';
import {
  AdaptateurCollectesDemande,
  AdaptateurImpayes,
  AdaptateurPassagesDemande,
  AdaptateurQuartiersDemande,
  DepotAbonnementsPrisma,
  DepotDemandesPrisma,
  DepotFormulesPrisma,
  DepotInscriptionsPassagePrisma,
  DepotZonesDemandeesPrisma,
  NotificateurCollecteurs,
} from './infrastructure/depots-prisma';
import { ControleurAbonnements, ControleurDemandes } from './presentation/controleurs';
import { busPartage, BUS_EVENEMENTS } from '../../commun/bus';
import type { BusEvenements, Horloge } from '@ecocollecte/noyau';

/**
 * Module Demande et abonnement (M-DEM) — UC-04 à UC-08.
 * Import du module Paiement pour sa seule interface publiée (tarification) :
 * la règle de dépendance reste orientée vers le domaine, jamais circulaire.
 */
@Module({
  imports: [
    CommunsModule,
    PrismaModule,
    GeolocalisationModule,
    NotificationModule,
    IdentiteModule,
    PaiementModule,
  ],
  controllers: [ControleurDemandes, ControleurAbonnements],
  providers: [
    DepotDemandesPrisma,
    DepotAbonnementsPrisma,
    DepotFormulesPrisma,
    DepotZonesDemandeesPrisma,
    DepotInscriptionsPassagePrisma,
    AdaptateurQuartiersDemande,
    AdaptateurImpayes,
    AdaptateurCollectesDemande,
    AdaptateurPassagesDemande,
    NotificateurCollecteurs,
    { provide: LECTURE_DEMANDES, useExisting: DepotDemandesPrisma },
    { provide: ECRITURE_DEMANDES, useExisting: DepotDemandesPrisma },
    { provide: DEPOT_ABONNEMENTS, useExisting: DepotAbonnementsPrisma },
    { provide: DEPOT_FORMULES, useExisting: DepotFormulesPrisma },
    { provide: DEPOT_ZONES_DEMANDEES, useExisting: DepotZonesDemandeesPrisma },
    { provide: DEPOT_INSCRIPTIONS_PASSAGE, useExisting: DepotInscriptionsPassagePrisma },
    { provide: LECTURE_QUARTIERS_DEMANDE, useExisting: AdaptateurQuartiersDemande },
    { provide: LECTURE_IMPAYES, useExisting: AdaptateurImpayes },
    { provide: LECTURE_COLLECTES_DEMANDE, useExisting: AdaptateurCollectesDemande },
    { provide: LECTURE_PASSAGES_DEMANDE, useExisting: AdaptateurPassagesDemande },
    { provide: NOTIFICATEUR_DEMANDE, useExisting: NotificateurCollecteurs },

    {
      provide: CreerDemande,
      useFactory: (
        demandes,
        lecture,
        quartiers,
        impayes,
        tarification,
        abonnements,
        zonesDemandees,
        bus: BusEvenements,
        horloge: Horloge,
      ) =>
        new CreerDemande(
          demandes,
          lecture,
          quartiers,
          impayes,
          tarification,
          abonnements,
          zonesDemandees,
          bus,
          horloge,
          {
            maxDemandesSimultanees: PARAMETRES_DEFAUT.MAX_DEMANDES_SIMULTANEES,
            delaiMinimalCreneauHeures: PARAMETRES_DEFAUT.DELAI_MINIMUM_CRENEAU_HEURES,
          },
        ),
      inject: [
        ECRITURE_DEMANDES,
        LECTURE_DEMANDES,
        LECTURE_QUARTIERS_DEMANDE,
        LECTURE_IMPAYES,
        SERVICE_TARIFICATION,
        DEPOT_ABONNEMENTS,
        DEPOT_ZONES_DEMANDEES,
        BUS_EVENEMENTS,
        HORLOGE,
      ],
    },
    {
      provide: ConsulterDemande,
      useFactory: (lecture) => new ConsulterDemande(lecture),
      inject: [LECTURE_DEMANDES],
    },
    {
      provide: ConsulterDemandes,
      useFactory: (lecture) => new ConsulterDemandes(lecture),
      inject: [LECTURE_DEMANDES],
    },
    {
      provide: ReporterDemande,
      useFactory: (lecture, demandes, horloge: Horloge) =>
        new ReporterDemande(lecture, demandes, horloge, PARAMETRES_DEFAUT.DELAI_MINIMUM_CRENEAU_HEURES),
      inject: [LECTURE_DEMANDES, ECRITURE_DEMANDES, HORLOGE],
    },
    {
      provide: AnnulerDemande,
      useFactory: (lecture, demandes, bus: BusEvenements) =>
        new AnnulerDemande(lecture, demandes, bus),
      inject: [LECTURE_DEMANDES, ECRITURE_DEMANDES, BUS_EVENEMENTS],
    },
    {
      provide: ConfirmerDemande,
      useFactory: (lecture, demandes, collectes, bus: BusEvenements, horloge: Horloge) =>
        new ConfirmerDemande(
          lecture,
          demandes,
          collectes,
          bus,
          horloge,
          PARAMETRES_DEFAUT.DELAI_IRREVERSIBILITE_HEURES,
        ),
      inject: [LECTURE_DEMANDES, ECRITURE_DEMANDES, LECTURE_COLLECTES_DEMANDE, BUS_EVENEMENTS, HORLOGE],
    },
    {
      provide: ConfirmerAutomatiquement,
      useFactory: (lecture, demandes, bus: BusEvenements, horloge: Horloge) =>
        new ConfirmerAutomatiquement(
          lecture,
          demandes,
          bus,
          horloge,
          PARAMETRES_DEFAUT.DELAI_CONFIRMATION_AUTOMATIQUE_HEURES,
        ),
      inject: [LECTURE_DEMANDES, ECRITURE_DEMANDES, BUS_EVENEMENTS, HORLOGE],
    },
    {
      provide: SouscrireAbonnement,
      useFactory: (formules, abonnements, horloge: Horloge) =>
        new SouscrireAbonnement(formules, abonnements, horloge),
      inject: [DEPOT_FORMULES, DEPOT_ABONNEMENTS, HORLOGE],
    },
    {
      provide: RenouvelerAbonnement,
      useFactory: (abonnements) => new RenouvelerAbonnement(abonnements),
      inject: [DEPOT_ABONNEMENTS],
    },
    {
      provide: ModifierAbonnement,
      useFactory: (abonnements) => new ModifierAbonnement(abonnements),
      inject: [DEPOT_ABONNEMENTS],
    },
    {
      provide: ConsulterCalendrier,
      useFactory: (passages, inscriptions) => new ConsulterCalendrier(passages, inscriptions),
      inject: [LECTURE_PASSAGES_DEMANDE, DEPOT_INSCRIPTIONS_PASSAGE],
    },
    {
      provide: SInscrirePassage,
      useFactory: (inscriptions) => new SInscrirePassage(inscriptions),
      inject: [DEPOT_INSCRIPTIONS_PASSAGE],
    },
    {
      provide: ConsulterFormules,
      useFactory: (formules) => new ConsulterFormules(formules),
      inject: [DEPOT_FORMULES],
    },

    // Écouteurs du bus d'événements (règles 4 et 5).
    {
      provide: DiffuserSurPaiementConfirme,
      useFactory: (lecture, demandes, quartiers, notificateur) => {
        const ecouteur = new DiffuserSurPaiementConfirme(
          lecture,
          demandes,
          quartiers,
          notificateur,
          busPartage,
        );
        ecouteur.sAbonner(busPartage);
        return ecouteur;
      },
      inject: [LECTURE_DEMANDES, ECRITURE_DEMANDES, LECTURE_QUARTIERS_DEMANDE, NOTIFICATEUR_DEMANDE],
    },
    {
      provide: DecrementerAbonnementSurConfirmation,
      useFactory: (abonnements) => {
        const ecouteur = new DecrementerAbonnementSurConfirmation(abonnements);
        ecouteur.sAbonner(busPartage);
        return ecouteur;
      },
      inject: [DEPOT_ABONNEMENTS],
    },

    {
      provide: GardeJeton,
      useFactory: (jetons) => new GardeJeton(jetons),
      inject: [SERVICE_JETONS],
    },
  ],
  exports: [LECTURE_DEMANDES, ECRITURE_DEMANDES, LECTURE_QUARTIERS_DEMANDE, ConfirmerAutomatiquement],
})
export class DemandeModule {}
