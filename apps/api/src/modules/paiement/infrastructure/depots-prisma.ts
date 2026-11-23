import { Inject, Injectable } from '@nestjs/common';
import { Montant, PARAMETRES_DEFAUT, Reference } from '@ecocollecte/noyau';
import { PRISMA } from '../../../commun/prisma.module';
import {
  CompteRecompense,
  GrilleTarifaire,
  OperationPoints,
  Paiement,
  Recompense,
  Tarif,
} from '../domaine/entites';
import type { StatutPaiement } from '../domaine/entites';
import type {
  BaremePoints,
  DepotComptesPoints,
  DepotGrilles,
  DepotOperationsPoints,
  DepotRecompenses,
  EcriturePaiements,
  LectureComptePoints,
  LectureDemandesPaiement,
  LectureMenagesPaiement,
  LecturePaiements,
} from '../domaine/ports';

/* ---------------------------------------------------------------------------
 * Adaptateurs Prisma du module Paiement et récompenses.
 * ------------------------------------------------------------------------- */

interface LignePaiement {
  id: string;
  menageId: string;
  demandeId: string | null;
  abonnementId: string | null;
  montant: number;
  moyen: string;
  reference: string;
  statut: string;
  horodatage: Date;
  recu?: { numero: string; emisLe: Date } | null;
}

function versPaiement(ligne: LignePaiement): Paiement {
  const paiement = Paiement.initie(
    ligne.id,
    ligne.menageId,
    ligne.demandeId,
    ligne.abonnementId,
    Montant.creer(ligne.montant),
    ligne.moyen as Paiement['moyen'],
    Reference.creer(ligne.reference),
    ligne.horodatage,
  );
  // Rétablissement du statut après reconstitution (les transitions sont contrôlées).
  switch (ligne.statut) {
    case 'EN_COURS':
      paiement.lancer();
      break;
    case 'CONFIRME':
      paiement.lancer();
      paiement.confirmer(ligne.recu?.emisLe ?? ligne.horodatage);
      break;
    case 'ECHOUE':
      paiement.echouer();
      break;
    case 'REMBOURSE':
      paiement.lancer();
      paiement.confirmer(ligne.horodatage);
      paiement.rembourser();
      break;
  }
  return paiement;
}

function versLigne(paiement: Paiement): LignePaiement {
  return {
    id: paiement.id,
    menageId: paiement.menageId,
    demandeId: paiement.demandeId,
    abonnementId: paiement.abonnementId,
    montant: paiement.montant.valeur,
    moyen: paiement.moyen,
    reference: paiement.reference.valeur,
    statut: paiement.lireStatut(),
    horodatage: paiement.horodatage,
    recu: paiement.produireRecu() ?? null,
  };
}

@Injectable()
export class DepotPaiementsPrisma implements LecturePaiements, EcriturePaiements {
  constructor(@Inject(PRISMA) private readonly prisma: { paiement: DepotBrutPaiement }) {}

  async parId(id: string) {
    const ligne = await this.prisma.paiement.findUnique({ where: { id } });
    return ligne ? versPaiement(ligne) : null;
  }

  async parReference(reference: string) {
    const ligne = await this.prisma.paiement.findUnique({ where: { reference } });
    return ligne ? versPaiement(ligne) : null;
  }

  async parStatut(statut: StatutPaiement) {
    const lignes = await this.prisma.paiement.findMany({ where: { statut } });
    return lignes.map(versPaiement);
  }

  async impayesBloquants(menageId: string) {
    const lignes = await this.prisma.paiement.findMany({
      where: { menageId, statut: 'ECHOUE' },
    });
    return lignes.map(versPaiement);
  }

  async enregistrer(paiement: Paiement) {
    const ligne = versLigne(paiement);
    await this.prisma.paiement.upsert({
      where: { id: ligne.id },
      create: ligne,
      update: ligne,
    });
  }
}

interface DepotBrutPaiement {
  findUnique(args: { where: { id?: string; reference?: string } }): Promise<LignePaiement | null>;
  findMany(args: { where?: Record<string, unknown> }): Promise<LignePaiement[]>;
  upsert(args: { where: { id: string }; create: LignePaiement; update: LignePaiement }): Promise<LignePaiement>;
}

interface LigneGrille {
  version: number;
  dateEffet: Date;
  active: boolean;
  tarifs: Array<{
    quartierId: string;
    typeService: 'PONCTUELLE' | 'ABONNEMENT';
    prix: number;
    supplements?: Array<{ libelle: string; prix: number }>;
  }>;
}

function versGrille(ligne: LigneGrille): GrilleTarifaire {
  return GrilleTarifaire.creer(
    ligne.version,
    ligne.dateEffet,
    ligne.tarifs.map(
      (t) =>
        new Tarif(
          t.quartierId,
          t.typeService,
          Montant.creer(t.prix),
          (t.supplements ?? []).map((s) => ({ libelle: s.libelle, prix: Montant.creer(s.prix) })),
        ),
    ),
    ligne.active,
  );
}

@Injectable()
export class DepotGrillesPrisma implements DepotGrilles {
  constructor(@Inject(PRISMA) private readonly prisma: { grilleTarifaire: DepotBrutGrille }) {}

  async active() {
    const lignes = await this.prisma.grilleTarifaire.findMany({
      where: { active: true },
    });
    const active = lignes.sort((a, b) => b.version - a.version)[0];
    return active ? versGrille(active) : null;
  }

  async parVersion(version: number) {
    const ligne = await this.prisma.grilleTarifaire.findUnique({ where: { version } });
    return ligne ? versGrille(ligne) : null;
  }

  async lister() {
    const lignes = await this.prisma.grilleTarifaire.findMany({});
    return lignes.sort((a, b) => b.version - a.version).map(versGrille);
  }

  async enregistrer(grille: GrilleTarifaire) {
    const ligne: LigneGrille = {
      version: grille.version,
      dateEffet: grille.dateEffet,
      active: grille.estActive(),
      tarifs: grille.tarifs.map((t) => ({
        quartierId: t.quartierId,
        typeService: t.typeService,
        prix: t.prix.valeur,
        supplements: t.supplements.map((s) => ({ libelle: s.libelle, prix: s.prix.valeur })),
      })),
    };
    await this.prisma.grilleTarifaire.upsert({
      where: { version: ligne.version },
      create: ligne,
      update: ligne,
    });
  }
}

interface DepotBrutGrille {
  findUnique(args: { where: { version: number } }): Promise<LigneGrille | null>;
  findMany(args?: { where?: Record<string, unknown> }): Promise<LigneGrille[]>;
  upsert(args: { where: { version: number }; create: LigneGrille; update: LigneGrille }): Promise<LigneGrille>;
}

@Injectable()
export class DepotComptesPointsPrisma implements DepotComptesPoints, LectureComptePoints {
  constructor(@Inject(PRISMA) private readonly prisma: { compteRecompense: DepotBrutComptes }) {}

  async parMenage(menageId: string) {
    const ligne = await this.prisma.compteRecompense.findUnique({ where: { menageId } });
    return ligne ? new CompteRecompense(ligne.menageId, ligne.solde, ligne.cumulTotal) : null;
  }

  async enregistrer(compte: CompteRecompense) {
    await this.prisma.compteRecompense.upsert({
      where: { menageId: compte.menageId },
      create: {
        menageId: compte.menageId,
        solde: compte.lireSolde(),
        cumulTotal: compte.lireCumulTotal(),
      },
      update: { solde: compte.lireSolde(), cumulTotal: compte.lireCumulTotal() },
    });
  }

  async soldeDe(menageId: string) {
    const compte = await this.parMenage(menageId);
    return compte
      ? { solde: compte.lireSolde(), cumulTotal: compte.lireCumulTotal() }
      : { solde: 0, cumulTotal: 0 };
  }
}

interface DepotBrutComptes {
  findUnique(args: { where: { menageId: string } }): Promise<{ menageId: string; solde: number; cumulTotal: number } | null>;
  upsert(args: {
    where: { menageId: string };
    create: { menageId: string; solde: number; cumulTotal: number };
    update: { solde: number; cumulTotal: number };
  }): Promise<unknown>;
}

@Injectable()
export class DepotOperationsPointsPrisma implements DepotOperationsPoints {
  constructor(@Inject(PRISMA) private readonly prisma: { operationPoints: DepotBrutOperations }) {}

  async enregistrer(operation: OperationPoints) {
    await this.prisma.operationPoints.create({
      data: {
        id: operation.id,
        compteId: operation.compteId,
        sens: operation.sens,
        points: operation.points,
        motif: operation.motif,
        date: operation.date,
      },
    });
  }

  async historique(menageId: string) {
    const lignes = await this.prisma.operationPoints.findMany({
      where: { compteId: menageId },
    });
    return lignes
      .map(
        (ligne) =>
          new OperationPoints(
            ligne.id,
            ligne.compteId,
            ligne.sens,
            ligne.points,
            ligne.motif,
            ligne.date,
          ),
      )
      .sort((a, b) => b.date.getTime() - a.date.getTime());
  }
}

interface LigneOperation {
  id: string;
  compteId: string;
  sens: 'CREDIT' | 'DEBIT';
  points: number;
  motif: string;
  date: Date;
}

interface DepotBrutOperations {
  create(args: { data: LigneOperation }): Promise<LigneOperation>;
  findMany(args?: { where?: { compteId?: string } }): Promise<LigneOperation[]>;
}

@Injectable()
export class DepotRecompensesPrisma implements DepotRecompenses {
  constructor(@Inject(PRISMA) private readonly prisma: { recompense: DepotBrutRecompenses }) {}

  async lister() {
    const lignes = await this.prisma.recompense.findMany({});
    return lignes.map((l) => new Recompense(l.code, l.libelle, l.coutPoints, l.type, l.stock));
  }

  async parCode(code: string) {
    const ligne = await this.prisma.recompense.findUnique({ where: { code } });
    return ligne ? new Recompense(ligne.code, ligne.libelle, ligne.coutPoints, ligne.type, ligne.stock) : null;
  }

  async enregistrer(recompense: Recompense) {
    await this.prisma.recompense.upsert({
      where: { code: recompense.code },
      create: {
        code: recompense.code,
        libelle: recompense.libelle,
        coutPoints: recompense.coutPoints,
        type: recompense.type,
        stock: recompense.lireStock(),
      },
      update: { stock: recompense.lireStock() },
    });
  }
}

interface LigneRecompense {
  code: string;
  libelle: string;
  coutPoints: number;
  type: 'REMISE' | 'OBJET' | 'SERVICE';
  stock: number;
}

interface DepotBrutRecompenses {
  findMany(args?: { where?: Record<string, unknown> }): Promise<LigneRecompense[]>;
  findUnique(args: { where: { code: string } }): Promise<LigneRecompense | null>;
  upsert(args: {
    where: { code: string };
    create: LigneRecompense;
    update: Partial<LigneRecompense>;
  }): Promise<LigneRecompense>;
}

/** Barème des points — défauts du noyau, surcharge « baremePoints » en base. */
@Injectable()
export class BaremePointsPrisma implements BaremePoints {
  constructor(@Inject(PRISMA) private readonly prisma: { parametre: DepotBrutParametre }) {}

  async lireBareme() {
    const ligne = await this.prisma.parametre.findUnique({ where: { cle: 'baremePoints' } });
    const valeur = (ligne?.valeur ?? {}) as {
      pointsParCollecte?: number;
      pointsParEvaluation?: number;
    };
    return {
      pointsParCollecte: valeur.pointsParCollecte ?? PARAMETRES_DEFAUT.POINTS_PAR_COLLECTE,
      pointsParEvaluation: valeur.pointsParEvaluation ?? PARAMETRES_DEFAUT.POINTS_PAR_EVALUATION,
    };
  }

  async pointsParCollecte() {
    return (await this.lireBareme()).pointsParCollecte;
  }

  async pointsParEvaluation() {
    return (await this.lireBareme()).pointsParEvaluation;
  }
}

interface DepotBrutParametre {
  findUnique(args: { where: { cle: string } }): Promise<{ cle: string; valeur: unknown } | null>;
}

/** Lectures étroites (persistance partagée, aucune dépendance circulaire de modules). */
@Injectable()
export class AdaptateurLecturesPaiement implements LectureDemandesPaiement, LectureMenagesPaiement {
  constructor(@Inject(PRISMA) private readonly prisma: { demande: DepotBrutDemande; utilisateur: DepotBrutUtilisateur }) {}

  async parId(id: string) {
    const ligne = await this.prisma.demande.findUnique({ where: { id } });
    return ligne
      ? { id: ligne.id, menageId: ligne.menageId, montant: ligne.montant, statut: ligne.statut }
      : null;
  }

  async menageParId(id: string) {
    const ligne = await this.prisma.utilisateur.findUnique({ where: { id } });
    return ligne ? { id: ligne.id, telephone: ligne.telephone } : null;
  }
}

interface DepotBrutDemande {
  findUnique(args: { where: { id: string } }): Promise<{
    id: string;
    menageId: string;
    montant: number;
    statut: string;
  } | null>;
}

interface DepotBrutUtilisateur {
  findUnique(args: { where: { id: string } }): Promise<{ id: string; telephone: string } | null>;
}
