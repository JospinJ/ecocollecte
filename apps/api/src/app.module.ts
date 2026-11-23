import { Module } from '@nestjs/common';
import { CommunsModule } from './commun/communs.module';
import { IdentiteModule } from './modules/identite/identite.module';
import { DemandeModule } from './modules/demande/demande.module';
import { PaiementModule } from './modules/paiement/paiement.module';
import { CollecteModule } from './modules/collecte/collecte.module';
import { ExploitationModule } from './modules/exploitation/exploitation.module';
import { AdministrationModule } from './modules/administration/administration.module';
import { SynchronisationModule } from './transverses/synchronisation/synchronisation.module';

/**
 * Assemblage racine de l'API EcoCollecte.
 * Ordre de déclaration = ordre de lecture du dossier de conception :
 * identité, demande, paiement, collecte, exploitation, administration,
 * et les transverses (synchronisation ; notification, géolocalisation et
 * audit sont importés par les modules qui les utilisent).
 */
@Module({
  imports: [
    CommunsModule,
    IdentiteModule,
    PaiementModule,
    DemandeModule,
    CollecteModule,
    ExploitationModule,
    AdministrationModule,
    SynchronisationModule,
  ],
})
export class AppModule {}
