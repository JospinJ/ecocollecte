import { Module } from '@nestjs/common';
import { CommunsModule } from '../../commun/communs.module';
import { PrismaModule } from '../../commun/prisma.module';
import { HORLOGE } from '../../commun/bus';
import { GardeJeton } from '../../commun/garde';
import { AuditModule } from '../../transverses/audit/audit.module';
import { JOURNAL_AUDIT } from '../../transverses/audit/domaine/ports';
import { NotificationModule } from '../../transverses/notification/notification.module';
import { DEPOT_NOTIFICATIONS } from '../../transverses/notification/domaine/ports';
import { IdentiteModule } from '../identite/identite.module';
import { SERVICE_HACHAGE, SERVICE_JETONS, SERVICE_OTP } from '../identite/domaine/ports';
import { PaiementModule } from '../paiement/paiement.module';
import { CONFIGURATION_SIMULATION } from '../paiement/domaine/ports';
import { DEPOT_SAUVEGARDES, GESTION_COMPTES } from './domaine/ports';
import {
  ConsulterEtatIntegrations,
  ConsulterJournaux,
  GererComptes,
  GererParametres,
  GererQuartiers,
  PiloterSimulation,
} from './application/cas-utilisation';
import {
  AdaptateurComptesPrisma,
  DepotParametresPrisma,
  DepotQuartiersPrisma,
  DepotSauvegardesPrisma,
  ServiceSauvegardeSimule,
} from './infrastructure/depots-prisma';
import { ControleurAdministration } from './presentation/controleurs';
import type { Horloge } from '@ecocollecte/noyau';

/** Module Administration (M-ADM) — UC-21 à UC-24. */
@Module({
  imports: [CommunsModule, PrismaModule, AuditModule, NotificationModule, IdentiteModule, PaiementModule],
  controllers: [ControleurAdministration],
  providers: [
    DepotQuartiersPrisma,
    DepotParametresPrisma,
    AdaptateurComptesPrisma,
    DepotSauvegardesPrisma,
    ServiceSauvegardeSimule,
    {
      // UC-24 : la console liste et lance les sauvegardes via un seul port.
      provide: DEPOT_SAUVEGARDES,
      useFactory: (depot: DepotSauvegardesPrisma, service: ServiceSauvegardeSimule) => ({
        lister: () => depot.lister(),
        lancer: () => service.lancer(),
      }),
      inject: [DepotSauvegardesPrisma, ServiceSauvegardeSimule],
    },
    {
      provide: GererComptes,
      useFactory: (comptes, journal, horloge: Horloge, hachage: { hacher(mot: string): Promise<string> }) =>
        new GererComptes(comptes, journal, hachage, horloge),
      inject: [GESTION_COMPTES, JOURNAL_AUDIT, HORLOGE, SERVICE_HACHAGE],
    },
    {
      provide: GESTION_COMPTES,
      useExisting: AdaptateurComptesPrisma,
    },
    {
      provide: GererQuartiers,
      useFactory: (quartiers, journal, horloge: Horloge) =>
        new GererQuartiers(quartiers, journal, horloge),
      inject: [DepotQuartiersPrisma, JOURNAL_AUDIT, HORLOGE],
    },
    { provide: GererParametres, useFactory: (p) => new GererParametres(p), inject: [DepotParametresPrisma] },
    {
      provide: ConsulterEtatIntegrations,
      useFactory: (configuration, otp, notifications) =>
        new ConsulterEtatIntegrations(
          configuration,
          otp,
          notifications,
          process.env.PASSERELLE_PAIEMENT ?? 'simulee',
        ),
      inject: [CONFIGURATION_SIMULATION, SERVICE_OTP, DEPOT_NOTIFICATIONS],
    },
    {
      provide: PiloterSimulation,
      useFactory: (configuration) => new PiloterSimulation(configuration),
      inject: [CONFIGURATION_SIMULATION],
    },
    {
      provide: ConsulterJournaux,
      useFactory: (journal) => new ConsulterJournaux(journal),
      inject: [JOURNAL_AUDIT],
    },
    { provide: GardeJeton, useFactory: (jetons) => new GardeJeton(jetons), inject: [SERVICE_JETONS] },
  ],
  exports: [DepotQuartiersPrisma, DepotParametresPrisma],
})
export class AdministrationModule {}
