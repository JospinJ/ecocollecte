import { Module } from '@nestjs/common';
import { PrismaModule } from '../../commun/prisma.module';
import { JOURNAL_AUDIT } from './domaine/ports';
import { DepotJournalAuditPrisma } from './infrastructure/depot-journal-prisma';

/** Transversale Audit : fournit le journal aux modules métier. */
@Module({
  imports: [PrismaModule],
  providers: [DepotJournalAuditPrisma, { provide: JOURNAL_AUDIT, useExisting: DepotJournalAuditPrisma }],
  exports: [JOURNAL_AUDIT],
})
export class AuditModule {}
