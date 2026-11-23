import { Inject, Injectable } from '@nestjs/common';
import { PRISMA } from '../../../commun/prisma.module';
import { MEMOIRE_OPERATIONS, ARBITRAGES } from '../application/recevoir-lot';
import type {
  DepotArbitrages,
  MemoireOperations,
  ResultatOperation,
} from '../application/recevoir-lot';

/* Adaptateurs Prisma de la synchronisation (idempotence + arbitrage). */

@Injectable()
export class MemoireOperationsPrisma implements MemoireOperations {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: { operationTraitee: { findUnique(args: { where: { cle: string } }): Promise<{ cle: string } | null>; create(args: { data: Record<string, unknown> }): Promise<unknown> } },
  ) {}

  async dejaTraitee(cle: string) {
    return (await this.prisma.operationTraitee.findUnique({ where: { cle } })) !== null;
  }

  async seSouvenir(cle: string, resultat: ResultatOperation) {
    await this.prisma.operationTraitee.create({
      data: {
        cle,
        statut: resultat.statut,
        idObjet: resultat.id ?? null,
        horodatage: new Date(),
      },
    });
  }
}

@Injectable()
export class DepotArbitragesPrisma implements DepotArbitrages {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: { arbitrage: { create(args: { data: Record<string, unknown> }): Promise<unknown>; findMany(args?: { where?: Record<string, unknown> }): Promise<Array<{ cle: string; demandeId: string; motif: string; horodatageSaisie: Date }>> } },
  ) {}

  async ouvrir(arbitrage: { cle: string; demandeId: string; motif: string; horodatageSaisie: Date }) {
    await this.prisma.arbitrage.create({
      data: {
        cle: arbitrage.cle,
        demandeId: arbitrage.demandeId,
        motif: arbitrage.motif,
        horodatageSaisie: arbitrage.horodatageSaisie,
        statut: 'OUVERT',
      },
    });
  }

  async lister() {
    return this.prisma.arbitrage.findMany({});
  }
}

export { MEMOIRE_OPERATIONS, ARBITRAGES };
