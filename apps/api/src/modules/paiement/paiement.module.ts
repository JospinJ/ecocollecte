import { Module } from '@nestjs/common';
import { CommunsModule } from '../../commun/communs.module';
import { PrismaModule } from '../../commun/prisma.module';
import { GardeJeton } from '../../commun/garde';
import { AuditModule } from '../../transverses/audit/audit.module';
import { SERVICE_JETONS } from '../identite/domaine/ports';
import { ServiceJetonsHmac } from '../identite/infrastructure/services';
import {
  BAREME_POINTS,
  CONFIGURATION_SIMULATION,
  DEPOT_COMPTES_POINTS,
  DEPOT_GRILLES,
  DEPOT_OPERATIONS_POINTS,
  DEPOT_RECOMPENSES,
  ECRITURE_PAIEMENTS,
  LECTURE_COMPTE_POINTS,
  LECTURE_DEMANDES_PAIEMENT,
  LECTURE_MENAGES_PAIEMENT,
  LECTURE_PAIEMENTS,
  PASSERELLES,
  SERVICE_TARIFICATION,
} from './domaine/ports';
import { BUS_EVENEMENTS, HORLOGE } from '../../commun/bus';
import {
  CrediterPoints,
  CrediterPointsSurConfirmation,
  DebiterPoints,
  DebiterPointsSurAnnulation,
  EncaisserDemande,
  PayerAbonnement,
  ReconcilierRappel,
  ReleverPasserelles,
  RembourserPaiement,
  ConsulterGrille,
  ConsulterHistoriquePoints,
  CreerVersionGrille,
  ServiceEncaissement,
  UtiliserRecompense,
} from './application/cas-utilisation';
import {
  AdaptateurLecturesPaiement,
  BaremePointsPrisma,
  DepotComptesPointsPrisma,
  DepotGrillesPrisma,
  DepotOperationsPointsPrisma,
  DepotPaiementsPrisma,
  DepotRecompensesPrisma,
} from './infrastructure/depots-prisma';
import { ConfigurationSimulationMemoire } from './infrastructure/configuration-simulation';
import { PasserelleSimulee } from './infrastructure/passerelle-simulee';
import { PaiementEspeces } from './infrastructure/paiement-especes';
import { PasserelleMomo } from './infrastructure/passerelle-momo';
import { PasserelleOrangeMoney } from './infrastructure/passerelle-orange';
import {
  ControleurPaiements,
  ControleurPoints,
  ControleurRecompenses,
} from './presentation/controleurs';
import type { BusEvenements, Horloge } from '@ecocollecte/noyau';
import { JOURNAL_AUDIT } from '../../transverses/audit/domaine/ports';

/**
 * Module Paiement et récompenses (M-PAI) — UC-09 à UC-11.
 *
 * SEUL endroit où le choix de la passerelle est fait :
 *   PASSERELLE_PAIEMENT=simulee|momo|orange.
 * Le basculement ne modifie aucune autre ligne du projet — c'est le test
 * grandeur nature du principe ouvert/fermé exigé par le cahier des charges.
 */
@Module({
  imports: [CommunsModule, PrismaModule, AuditModule],
  controllers: [ControleurPaiements, ControleurRecompenses, ControleurPoints],
  providers: [
    // Dépôts Prisma (un même adaptateur sert plusieurs interfaces étroites).
    DepotPaiementsPrisma,
    DepotGrillesPrisma,
    DepotComptesPointsPrisma,
    DepotOperationsPointsPrisma,
    DepotRecompensesPrisma,
    BaremePointsPrisma,
    AdaptateurLecturesPaiement,
    { provide: LECTURE_PAIEMENTS, useExisting: DepotPaiementsPrisma },
    { provide: ECRITURE_PAIEMENTS, useExisting: DepotPaiementsPrisma },
    { provide: DEPOT_GRILLES, useExisting: DepotGrillesPrisma },
    { provide: DEPOT_COMPTES_POINTS, useExisting: DepotComptesPointsPrisma },
    { provide: DEPOT_OPERATIONS_POINTS, useExisting: DepotOperationsPointsPrisma },
    { provide: DEPOT_RECOMPENSES, useExisting: DepotRecompensesPrisma },
    { provide: BAREME_POINTS, useExisting: BaremePointsPrisma },
    { provide: LECTURE_COMPTE_POINTS, useExisting: DepotComptesPointsPrisma },
    { provide: LECTURE_DEMANDES_PAIEMENT, useExisting: AdaptateurLecturesPaiement },
    { provide: LECTURE_MENAGES_PAIEMENT, useExisting: AdaptateurLecturesPaiement },

    // Panneau de simulation (état en mémoire, piloté depuis la console admin).
    { provide: CONFIGURATION_SIMULATION, useClass: ConfigurationSimulationMemoire },

    // Sélection des passerelles : LA ligne qui change avec PASSERELLE_PAIEMENT.
    {
      provide: PASSERELLES,
      useFactory: (configuration: ConfigurationSimulationMemoire) => {
        const choix = process.env.PASSERELLE_PAIEMENT ?? 'simulee';
        const delaiMs = Number(process.env.DELAIS_CONFIRMATION_SIMULATION_MS ?? 3000);
        const especes = new PaiementEspeces();
        if (choix === 'momo') {
          return [new PasserelleMomo(), especes];
        }
        if (choix === 'orange') {
          return [new PasserelleOrangeMoney(), especes];
        }
        return [
          new PasserelleSimulee({ moyen: 'MOMO', configuration, delaiMs }),
          new PasserelleSimulee({ moyen: 'ORANGE_MONEY', configuration, delaiMs }),
          especes,
        ];
      },
      inject: [CONFIGURATION_SIMULATION],
    },
    {
      provide: ServiceEncaissement,
      useFactory: (passerelles: unknown[]) => new ServiceEncaissement(passerelles as never),
      inject: [PASSERELLES],
    },

    // Cas d'utilisation : assemblage par fabriques, le domaine reste pur.
    {
      provide: EncaisserDemande,
      useFactory: (encaissement, paiements, bus: BusEvenements, horloge: Horloge) =>
        new EncaisserDemande(encaissement, paiements, bus, horloge),
      inject: [ServiceEncaissement, ECRITURE_PAIEMENTS, BUS_EVENEMENTS, HORLOGE],
    },
    {
      provide: PayerAbonnement,
      useFactory: (encaissement, paiements, bus: BusEvenements, horloge: Horloge) =>
        new PayerAbonnement(encaissement, paiements, bus, horloge),
      inject: [ServiceEncaissement, ECRITURE_PAIEMENTS, BUS_EVENEMENTS, HORLOGE],
    },
    {
      provide: ReconcilierRappel,
      useFactory: (lecture, paiements, bus: BusEvenements, horloge: Horloge) =>
        new ReconcilierRappel(lecture, paiements, bus, horloge),
      inject: [LECTURE_PAIEMENTS, ECRITURE_PAIEMENTS, BUS_EVENEMENTS, HORLOGE],
    },
    {
      provide: ReleverPasserelles,
      useFactory: (lecture, encaissement, reconciliation, horloge: Horloge) =>
        new ReleverPasserelles(lecture, encaissement, reconciliation, horloge),
      inject: [LECTURE_PAIEMENTS, ServiceEncaissement, ReconcilierRappel, HORLOGE],
    },
    {
      provide: RembourserPaiement,
      useFactory: (lecture, paiements, encaissement, horloge: Horloge) =>
        new RembourserPaiement(lecture, paiements, encaissement, horloge),
      inject: [LECTURE_PAIEMENTS, ECRITURE_PAIEMENTS, ServiceEncaissement, HORLOGE],
    },
    {
      provide: CrediterPoints,
      useFactory: (comptes, operations, bus: BusEvenements, horloge: Horloge) =>
        new CrediterPoints(comptes, operations, bus, horloge),
      inject: [DEPOT_COMPTES_POINTS, DEPOT_OPERATIONS_POINTS, BUS_EVENEMENTS, HORLOGE],
    },
    {
      provide: DebiterPoints,
      useFactory: (comptes, operations, bus: BusEvenements, horloge: Horloge) =>
        new DebiterPoints(comptes, operations, bus, horloge),
      inject: [DEPOT_COMPTES_POINTS, DEPOT_OPERATIONS_POINTS, BUS_EVENEMENTS, HORLOGE],
    },
    {
      provide: UtiliserRecompense,
      useFactory: (recompenses, comptes, debiter, horloge: Horloge) =>
        new UtiliserRecompense(recompenses, comptes, debiter, horloge),
      inject: [DEPOT_RECOMPENSES, DEPOT_COMPTES_POINTS, DebiterPoints, HORLOGE],
    },
    {
      provide: ConsulterHistoriquePoints,
      useFactory: (operations) => new ConsulterHistoriquePoints(operations),
      inject: [DEPOT_OPERATIONS_POINTS],
    },
    {
      provide: CreerVersionGrille,
      useFactory: (grilles, journal, horloge: Horloge) =>
        new CreerVersionGrille(grilles, journal, horloge),
      inject: [DEPOT_GRILLES, JOURNAL_AUDIT, HORLOGE],
    },
    {
      provide: ConsulterGrille,
      useFactory: (grilles) => new ConsulterGrille(grilles),
      inject: [DEPOT_GRILLES],
    },
    { provide: SERVICE_TARIFICATION, useExisting: ConsulterGrille },

    // Écouteurs d'événements de domaine (aucune dépendance circulaire).
    {
      provide: CrediterPointsSurConfirmation,
      useFactory: (crediter, bareme, bus: BusEvenements) => {
        const ecouteur = new CrediterPointsSurConfirmation(crediter, bareme);
        ecouteur.sAbonner(bus);
        return ecouteur;
      },
      inject: [CrediterPoints, BAREME_POINTS, BUS_EVENEMENTS],
    },
    {
      provide: DebiterPointsSurAnnulation,
      useFactory: (debiter, bareme, bus: BusEvenements) => {
        const ecouteur = new DebiterPointsSurAnnulation(debiter, bareme);
        ecouteur.sAbonner(bus);
        return ecouteur;
      },
      inject: [DebiterPoints, BAREME_POINTS, BUS_EVENEMENTS],
    },

    // Jetons HMAC sans état : même secret que le module Identité (qui importe ce module).
    {
      provide: SERVICE_JETONS,
      useFactory: () =>
        new ServiceJetonsHmac(process.env.JWT_SECRET ?? 'dev-secret-a-remplacer-absolument'),
    },
    GardeJeton,
  ],
  exports: [
    ServiceEncaissement,
    EncaisserDemande,
    PayerAbonnement,
    ConsulterGrille,
    CreerVersionGrille,
    CONFIGURATION_SIMULATION,
    LECTURE_COMPTE_POINTS,
    SERVICE_TARIFICATION,
  ],
})
export class PaiementModule {}
