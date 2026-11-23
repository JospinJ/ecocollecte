import { Module } from '@nestjs/common';
import { CommunsModule } from '../../commun/communs.module';
import { PrismaModule } from '../../commun/prisma.module';
import { HORLOGE } from '../../commun/bus';
import { DEPOT_NOTIFICATIONS, HEURES_AUTORISEES, SERVICE_NOTIFICATION } from './domaine/ports';
import { ServiceNotificationMetier } from './application/service';
import {
  CanalPousseDecrit,
  CanalSmsSimule,
  DepotNotificationsPrisma,
  HeuresAutoriseesPrisma,
} from './infrastructure/adaptateurs';
import type { Horloge } from '@ecocollecte/noyau';

/** Transversale Notification : utilisable par tous, ne dépend d'aucun module métier. */
@Module({
  imports: [CommunsModule, PrismaModule],
  providers: [
    DepotNotificationsPrisma,
    HeuresAutoriseesPrisma,
    { provide: DEPOT_NOTIFICATIONS, useExisting: DepotNotificationsPrisma },
    { provide: HEURES_AUTORISEES, useExisting: HeuresAutoriseesPrisma },
    {
      provide: SERVICE_NOTIFICATION,
      useFactory: (depot, horloge: Horloge, heures) =>
        new ServiceNotificationMetier(
          [new CanalSmsSimule(), new CanalPousseDecrit()],
          depot,
          horloge,
          heures,
        ),
      inject: [DEPOT_NOTIFICATIONS, HORLOGE, HEURES_AUTORISEES],
    },
  ],
  exports: [SERVICE_NOTIFICATION, DEPOT_NOTIFICATIONS],
})
export class NotificationModule {}
