import { Module } from '@nestjs/common';
import { GeometriePlane } from './domaine/geometrie';
import { SERVICE_CARTOGRAPHIE, SERVICE_GEOMETRIE } from './domaine/ports';
import { AdaptateurGeoapify } from './infrastructure/adaptateur-geoapify';

/**
 * Transversale géolocalisation : géométrie pure (aucun fournisseur) et
 * cartographie externe (adaptateur Geoapify). Ne dépend d'aucun module métier.
 */
@Module({
  providers: [
    { provide: SERVICE_GEOMETRIE, useClass: GeometriePlane },
    {
      provide: SERVICE_CARTOGRAPHIE,
      useFactory: () =>
        new AdaptateurGeoapify(
          process.env.GEOAPIFY_API_KEY ?? '',
          (url) => fetch(url),
          'https://api.geoapify.com',
        ),
    },
  ],
  exports: [SERVICE_GEOMETRIE, SERVICE_CARTOGRAPHIE],
})
export class GeolocalisationModule {}
