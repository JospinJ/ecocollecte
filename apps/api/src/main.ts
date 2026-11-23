import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { FiltreErreurs } from './filtres/erreur.filter';

/**
 * Point d'entrée de l'API EcoCollecte.
 * Toutes les routes sont préfixées par /api/v1 ; les erreurs métier sortent
 * toujours au format { code, message, details } exigé par le cahier des charges.
 */
async function demarrer(): Promise<void> {
  const application = await NestFactory.create(AppModule, { cors: true });
  application.setGlobalPrefix('api/v1');
  application.useGlobalFilters(new FiltreErreurs());
  const port = Number(process.env.PORT ?? 3000);
  await application.listen(port);
  console.info(`[api] EcoCollecte à l'écoute sur http://localhost:${port}/api/v1`);
}

demarrer();
