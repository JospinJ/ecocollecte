import { Module, Provider } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/** Jeton d'injection du client Prisma — unique instance partagée par les adaptateurs. */
export const PRISMA = Symbol('PRISMA');

const fournisseurPrisma: Provider = {
  provide: PRISMA,
  useFactory: () => new PrismaClient(),
};

/**
 * Module technique : fournit le client Prisma aux modules métier.
 * Le domaine ne voit jamais ce module : seuls les adaptateurs d'infrastructure l'injectent.
 */
@Module({
  providers: [fournisseurPrisma],
  exports: [fournisseurPrisma],
})
export class PrismaModule {}
