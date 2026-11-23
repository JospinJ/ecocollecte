import { Inject, Injectable } from '@nestjs/common';
import { PRISMA } from '../../../commun/prisma.module';
import { JOURNAL_AUDIT } from '../domaine/ports';
import type { EntreeJournal, JournalAudit } from '../domaine/ports';

/** Adaptateur Prisma du journal d'audit. */
@Injectable()
export class DepotJournalAuditPrisma implements JournalAudit {
  constructor(@Inject(PRISMA) private readonly prisma: { journalAudit: DepotBrutJournal }) {}

  async journaliser(entree: EntreeJournal): Promise<void> {
    await this.prisma.journalAudit.create({
      data: {
        id: `jou_${entree.horodatage.getTime()}_${Math.floor(Math.random() * 1e6)}`,
        acteurId: entree.acteurId,
        acteurNom: entree.acteurNom,
        action: entree.action,
        cible: entree.cible,
        valeurAvant: entree.valeurAvant ?? null,
        valeurApres: entree.valeurApres ?? null,
        horodatage: entree.horodatage,
      },
    });
  }

  async consulter(filtre?: { acteurId?: string; action?: string; limite?: number }) {
    const lignes = await this.prisma.journalAudit.findMany({
      where: { acteurId: filtre?.acteurId, action: filtre?.action },
      take: filtre?.limite ?? 100,
    });
    return lignes.map((ligne) => ({
      acteurId: ligne.acteurId,
      acteurNom: ligne.acteurNom,
      action: ligne.action,
      cible: ligne.cible,
      valeurAvant: ligne.valeurAvant ?? undefined,
      valeurApres: ligne.valeurApres ?? undefined,
      horodatage: ligne.horodatage,
    }));
  }
}

interface LigneJournal {
  id: string;
  acteurId: string;
  acteurNom: string;
  action: string;
  cible: string;
  valeurAvant: string | null;
  valeurApres: string | null;
  horodatage: Date;
}

interface DepotBrutJournal {
  create(args: { data: Omit<LigneJournal, 'id'> & { id: string } }): Promise<LigneJournal>;
  findMany(args: { where?: { acteurId?: string; action?: string }; take?: number }): Promise<LigneJournal[]>;
}
