import { Inject, Injectable } from '@nestjs/common';
import { Position } from '@ecocollecte/noyau';
import { PRISMA } from '../../../commun/prisma.module';
import { Collecte, Difficulte, Evaluation } from '../domaine/entites';
import type { MotifDifficulte } from '../domaine/entites';
import type {
  CompteurDifficultes,
  DepotDifficultes,
  DepotEvaluations,
  EcritureCollectes,
  GestionDisponibilite,
  LectureCollectes,
  LectureDomicilesCollecte,
  LectureMissions,
  ManipulationDemandes,
  VueDemandeTerrain,
  VueMission,
} from '../domaine/ports';
import type { DemandeCollecte } from '../../demande/domaine/entites';

/* ---------------------------------------------------------------------------
 * Adaptateurs du module Collecte terrain.
 * L'interface ManipulationDemandes est implémentée sur les ports PUBLIÉS du
 * module Demande : aucune entité interne de « demande » n'est manipulée ici,
 * seulement sa vue publique.
 * ------------------------------------------------------------------------- */

interface LigneCollecte {
  id: string;
  demandeId: string;
  collecteurId: string;
  horodatage: Date;
  latitude: number;
  longitude: number;
  precision: number;
  quantiteReelle: number;
  photoRef: string | null;
  codeConfirmation: string;
  confirmee: boolean;
  aVerifier: boolean;
  ecartMetres: number;
}

function versCollecte(ligne: LigneCollecte): Collecte {
  return new Collecte(
    ligne.id,
    ligne.demandeId,
    ligne.collecteurId,
    ligne.horodatage,
    Position.creer(ligne.latitude, ligne.longitude, ligne.precision, { confirmePrecisionFaible: true }),
    ligne.quantiteReelle,
    ligne.photoRef,
    ligne.codeConfirmation,
    ligne.confirmee,
    ligne.aVerifier,
    ligne.ecartMetres,
  );
}

@Injectable()
export class DepotCollectesPrisma implements EcritureCollectes, LectureCollectes {
  constructor(@Inject(PRISMA) private readonly prisma: { collecte: DepotBrutCollecte }) {}

  async enregistrer(collecte: Collecte) {
    const donnees = collecte.versDonnees();
    await this.prisma.collecte.upsert({
      where: { id: donnees.id },
      create: {
        id: donnees.id,
        demandeId: donnees.demandeId,
        collecteurId: donnees.collecteurId,
        horodatage: donnees.horodatage,
        latitude: donnees.position.latitude,
        longitude: donnees.position.longitude,
        precision: donnees.position.precision,
        quantiteReelle: donnees.quantiteReelle,
        photoRef: donnees.photoRef ?? null,
        codeConfirmation: donnees.codeConfirmation,
        confirmee: donnees.confirmee,
        aVerifier: donnees.aVerifier,
        ecartMetres: donnees.ecartMetres,
      },
      update: {
        quantiteReelle: donnees.quantiteReelle,
        confirmee: donnees.confirmee,
      },
    });
  }

  async parDemande(demandeId: string) {
    const ligne = await this.prisma.collecte.findUnique({ where: { demandeId } });
    return ligne ? versCollecte(ligne) : null;
  }

  async parCollecteur(collecteurId: string, horodatageMin?: Date) {
    const lignes = await this.prisma.collecte.findMany({
      where: { collecteurId, ...(horodatageMin ? { horodatage: { gte: horodatageMin } } : {}) },
    });
    return lignes.map(versCollecte);
  }
}

interface DepotBrutCollecte {
  findUnique(args: { where: { demandeId?: string; id?: string } }): Promise<LigneCollecte | null>;
  findMany(args?: { where?: Record<string, unknown> }): Promise<LigneCollecte[]>;
  upsert(args: { where: { id: string }; create: Record<string, unknown>; update: Record<string, unknown> }): Promise<LigneCollecte>;
}

@Injectable()
export class DepotDifficultesPrisma implements DepotDifficultes, CompteurDifficultes {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: {
      difficulte: DepotBrutDifficulte;
      demande: { findMany(args?: { where?: Record<string, unknown> }): Promise<Array<{ id: string; domicileId: string }>> };
    },
  ) {}

  async enregistrer(difficulte: Difficulte) {
    await this.prisma.difficulte.create({
      data: {
        id: difficulte.id,
        demandeId: difficulte.demandeId,
        collecteurId: difficulte.collecteurId,
        motif: difficulte.motif,
        commentaire: difficulte.commentaire ?? null,
        horodatage: difficulte.horodatage,
        latitude: difficulte.position?.latitude ?? null,
        longitude: difficulte.position?.longitude ?? null,
        photoRef: difficulte.photoRef ?? null,
      },
    });
  }

  async parDemande(demandeId: string) {
    const ligne = await this.prisma.difficulte.findFirst({ where: { demandeId } });
    return ligne ? this.versDifficulte(ligne) : null;
  }

  async compterParDomicile(_domicileId: string, _motif: MotifDifficulte) {
    // Comptage par domicile : jointure difficulte -> demande -> domicileId.
    const lignes = await this.prisma.difficulte.findMany({
      where: { motif: 'DOMICILE_INACCESSIBLE' },
    });
    const demandes = await this.prisma.demande.findMany({});
    const parDomicile = new Map<string, number>();
    for (const ligne of lignes) {
      const demande = demandes.find((d) => d.id === ligne.demandeId);
      if (demande) {
        parDomicile.set(demande.domicileId, (parDomicile.get(demande.domicileId) ?? 0) + 1);
      }
    }
    return parDomicile.get(_domicileId) ?? 0;
  }

  private versDifficulte(ligne: LigneDifficulte): Difficulte {
    return new Difficulte(
      ligne.id,
      ligne.demandeId,
      ligne.collecteurId,
      ligne.motif as MotifDifficulte,
      ligne.commentaire,
      ligne.horodatage,
      ligne.latitude != null && ligne.longitude != null
        ? Position.creer(ligne.latitude, ligne.longitude, 50, { confirmePrecisionFaible: true })
        : null,
      ligne.photoRef,
    );
  }
}

interface LigneDifficulte {
  id: string;
  demandeId: string;
  collecteurId: string;
  motif: string;
  commentaire: string | null;
  horodatage: Date;
  latitude: number | null;
  longitude: number | null;
  photoRef: string | null;
}

interface DepotBrutDifficulte {
  create(args: { data: Record<string, unknown> }): Promise<unknown>;
  findFirst(args: { where: Record<string, unknown> }): Promise<LigneDifficulte | null>;
  findMany(args?: { where?: Record<string, unknown> }): Promise<LigneDifficulte[]>;
}

@Injectable()
export class DepotEvaluationsPrisma implements DepotEvaluations {
  constructor(@Inject(PRISMA) private readonly prisma: { evaluation: DepotBrutEvaluation }) {}

  async enregistrer(evaluation: Evaluation) {
    await this.prisma.evaluation.create({
      data: {
        id: evaluation.id,
        collecteId: evaluation.collecteId,
        menageId: evaluation.menageId,
        note: evaluation.lireNote(),
        commentaire: null,
        date: evaluation.date,
      },
    });
  }

  async parCollecte(collecteId: string) {
    const ligne = await this.prisma.evaluation.findFirst({ where: { collecteId } });
    return ligne
      ? new Evaluation(
          ligne.id,
          ligne.collecteId,
          ligne.menageId,
          ligne.note,
          ligne.commentaire,
          ligne.date,
        )
      : null;
  }
}

interface DepotBrutEvaluation {
  create(args: { data: Record<string, unknown> }): Promise<unknown>;
  findFirst(args: { where: { collecteId: string } }): Promise<{
    id: string;
    collecteId: string;
    menageId: string;
    note: number;
    commentaire: string | null;
    date: Date;
  } | null>;
}

/** Manipulation des demandes — s'appuie sur les ports publiés du module Demande. */
@Injectable()
export class AdaptateurDemandesCollecte {
  constructor(
    private readonly lecture: { parId(id: string): Promise<DemandeCollecte | null> },
    private readonly ecriture: { enregistrer(demande: DemandeCollecte): Promise<void> },
  ) {}

  async trouver(demandeId: string): Promise<VueDemandeTerrain | null> {
    const demande = await this.lecture.parId(demandeId);
    return demande ? this.versVue(demande) : null;
  }

  async affecter(demandeId: string, collecteurId: string): Promise<boolean> {
    const demande = await this.lecture.parId(demandeId);
    if (!demande || demande.lireStatut() !== 'EN_ATTENTE') {
      return false;
    }
    demande.affecter(collecteurId);
    await this.ecriture.enregistrer(demande);
    return true;
  }

  async demarrer(demandeId: string): Promise<boolean> {
    const demande = await this.lecture.parId(demandeId);
    if (!demande) {
      return false;
    }
    demande.demarrer();
    await this.ecriture.enregistrer(demande);
    return true;
  }

  async realiser(demandeId: string, horodatage: Date): Promise<boolean> {
    const demande = await this.lecture.parId(demandeId);
    if (!demande) {
      return false;
    }
    demande.realiser(horodatage);
    await this.ecriture.enregistrer(demande);
    return true;
  }

  async marquerNonHonoree(demandeId: string): Promise<boolean> {
    const demande = await this.lecture.parId(demandeId);
    if (!demande) {
      return false;
    }
    demande.marquerNonHonoree();
    await this.ecriture.enregistrer(demande);
    return true;
  }

  private versVue(demande: DemandeCollecte): VueDemandeTerrain {
    return {
      id: demande.id,
      menageId: demande.menageId,
      statut: demande.lireStatut(),
      diffusee: demande.estDiffuseeAuxCollecteurs(),
      quartierId: demande.quartierId,
      domicileId: demande.domicileId,
      creneau: {
        debut: demande.lireCreneau().debut.toISOString(),
        fin: demande.lireCreneau().fin.toISOString(),
      },
      quantiteEstimee: demande.lireQuantiteEstimee(),
      collecteurId: demande.lireCollecteurId(),
    };
  }
}

/** Missions du collecteur : demandes diffusées de son quartier + affectées à lui. */
@Injectable()
export class AdaptateurMissions {
  constructor(@Inject(PRISMA) private readonly prisma: { demande: DepotBrutDemandeTerrain; utilisateur: DepotBrutUtilisateurTerrain; domicile: DepotBrutDomicileTerrain; quartier: DepotBrutQuartierTerrain }) {}

  async missionsDuCollecteur(collecteurId: string): Promise<VueMission[]> {
    const collecteur = await this.prisma.utilisateur.findUnique({ where: { id: collecteurId } });
    if (!collecteur) {
      return [];
    }
    const demandes = await this.prisma.demande.findMany({});
    const menages = await this.prisma.utilisateur.findMany({ where: { role: 'MENAGE' } });
    const domiciles = await this.prisma.domicile.findMany({});
    const quartiers = await this.prisma.quartier.findMany({});
    const retenues = demandes.filter(
      (d) =>
        (d.quartierId === collecteur.quartierId && d.statut === 'EN_ATTENTE' && d.diffusee) ||
        (d.collecteurId === collecteurId && ['AFFECTEE', 'EN_COURS'].includes(d.statut)),
    );
    return retenues.map((d) => {
      const menage = menages.find((m) => m.id === d.menageId);
      const domicile = domiciles.find((dom) => dom.id === d.domicileId);
      const quartier = quartiers.find((q) => q.id === d.quartierId);
      return {
        demandeId: d.id,
        menageNom: menage?.nom ?? '',
        menageTelephone: menage?.telephone ?? '',
        domicile: {
          position: {
            latitude: domicile?.latitude ?? 0,
            longitude: domicile?.longitude ?? 0,
          },
          repereAcces: domicile?.repereAcces ?? '',
          quartierNom: quartier?.nom ?? '',
        },
        creneau: { debut: d.creneauDebut.toISOString(), fin: d.creneauFin.toISOString() },
        quantiteEstimee: d.quantiteEstimee,
        statut: d.statut,
      };
    });
  }
}

interface LigneDemandeTerrain {
  id: string;
  menageId: string;
  quartierId: string;
  domicileId: string;
  collecteurId: string | null;
  statut: string;
  diffusee: boolean;
  creneauDebut: Date;
  creneauFin: Date;
  quantiteEstimee: number;
}

interface DepotBrutDemandeTerrain {
  findMany(args?: { where?: Record<string, unknown> }): Promise<LigneDemandeTerrain[]>;
}

interface DepotBrutUtilisateurTerrain {
  findUnique(args: { where: { id: string } }): Promise<{ quartierId: string | null } | null>;
  findMany(args?: { where?: Record<string, unknown> }): Promise<Array<{ id: string; nom: string; telephone: string }>>;
}

interface DepotBrutDomicileTerrain {
  findMany(args?: { where?: Record<string, unknown> }): Promise<Array<{ id: string; latitude: number; longitude: number; repereAcces: string }>>;
}

interface DepotBrutQuartierTerrain {
  findMany(args?: { where?: Record<string, unknown> }): Promise<Array<{ id: string; nom: string }>>;
}

/** Disponibilité et quartier du collecteur — table des utilisateurs (partagée). */
@Injectable()
export class AdaptateurDisponibilite implements GestionDisponibilite {
  constructor(@Inject(PRISMA) private readonly prisma: { utilisateur: DepotBrutUtilisateurDisponibilite }) {}

  async basculer(collecteurId: string, disponible: boolean) {
    await this.prisma.utilisateur.update({
      where: { id: collecteurId },
      data: { disponible },
    });
  }

  async quartierDuCollecteur(collecteurId: string) {
    const collecteur = await this.prisma.utilisateur.findUnique({ where: { id: collecteurId } });
    return collecteur?.quartierId ?? null;
  }
}

interface DepotBrutUtilisateurDisponibilite {
  update(args: { where: { id: string }; data: Record<string, unknown> }): Promise<unknown>;
  findUnique(args: { where: { id: string } }): Promise<{ quartierId: string | null } | null>;
}

/** Position du domicile visé (règle n° 6). */
@Injectable()
export class AdaptateurDomicilesCollecte implements LectureDomicilesCollecte {
  constructor(@Inject(PRISMA) private readonly prisma: { domicile: DepotBrutDomicilePosition }) {}

  async positionDuDomicile(domicileId: string) {
    const ligne = await this.prisma.domicile.findUnique({ where: { id: domicileId } });
    return ligne ? { latitude: ligne.latitude, longitude: ligne.longitude } : null;
  }
}

interface DepotBrutDomicilePosition {
  findUnique(args: { where: { id: string } }): Promise<{ latitude: number; longitude: number } | null>;
}

export { DepotCollectesPrisma as DepotCollectes };
