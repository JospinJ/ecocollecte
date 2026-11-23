import { Module } from '@nestjs/common';
import { fournisseurBus, fournisseurHorloge } from './bus';

/**
 * Module commun : bus d'événements de domaine et horloge partagés par tous
 * les modules. Aucune dépendance métier — le socle ne dépend de rien.
 */
@Module({
  providers: [fournisseurBus, fournisseurHorloge],
  exports: [fournisseurBus, fournisseurHorloge],
})
export class CommunsModule {}
