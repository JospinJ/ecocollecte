import { Module } from '@nestjs/common';
import { CommunsModule } from '../../commun/communs.module';
import { PrismaModule } from '../../commun/prisma.module';
import { GardeJeton } from '../../commun/garde';
import { IdentiteModule } from '../../modules/identite/identite.module';
import { SERVICE_JETONS } from '../../modules/identite/domaine/ports';
import { CollecteModule } from '../../modules/collecte/collecte.module';
import { BasculerDisponibilite, EnregistrerCollecte, SignalerDifficulte } from '../../modules/collecte/application/cas-utilisation';
import { ControleurSynchronisation } from './presentation/controleur';
import { RecevoirLotSynchronisation } from './application/recevoir-lot';
import { MemoireOperationsPrisma, DepotArbitragesPrisma } from './infrastructure/depots-prisma';
import { MEMOIRE_OPERATIONS, ARBITRAGES } from './application/recevoir-lot';

/**
 * Transversale Synchronisation (T-SYN) — POST /synchronisation.
 * Relie le mode hors ligne du mobile aux cas d'utilisation du module Collecte,
 * avec clé d'idempotence (règle 12) et arbitrage des conflits (UC-14).
 */
@Module({
  imports: [CommunsModule, PrismaModule, IdentiteModule, CollecteModule],
  controllers: [ControleurSynchronisation],
  providers: [
    MemoireOperationsPrisma,
    DepotArbitragesPrisma,
    { provide: MEMOIRE_OPERATIONS, useExisting: MemoireOperationsPrisma },
    { provide: ARBITRAGES, useExisting: DepotArbitragesPrisma },
    {
      provide: RecevoirLotSynchronisation,
      useFactory: (memoire, arbitrages, bascule, collecte, difficulte) =>
        new RecevoirLotSynchronisation(memoire, arbitrages, {
          basculerDisponibilite: (id, disponible) => bascule.executer(id, disponible),
          enregistrerCollecte: (id, donnees) => collecte.executer(id, donnees),
          signalerDifficulte: (id, donnees) => difficulte.executer(id, donnees),
        }),
      inject: [
        MEMOIRE_OPERATIONS,
        ARBITRAGES,
        BasculerDisponibilite,
        EnregistrerCollecte,
        SignalerDifficulte,
      ],
    },
    { provide: GardeJeton, useFactory: (jetons) => new GardeJeton(jetons), inject: [SERVICE_JETONS] },
  ],
})
export class SynchronisationModule {}
