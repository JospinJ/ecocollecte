import { Inject, Injectable } from '@nestjs/common';
import { Creneau, Montant } from '@ecocollecte/noyau';
import { PRISMA } from '../../../commun/prisma.module';
import type { Geometrie } from '../../../transverses/geolocalisation/domaine/geometrie';
import { SERVICE_GEOMETRIE } from '../../../transverses/geolocalisation/domaine/ports';
import { SERVICE_NOTIFICATION } from '../../../transverses/notification/domaine/ports';
import type { ServiceNotification } from '../../../transverses/notification/domaine/ports';
import { Abonnement, DemandeCollecte, Formule } from '../domaine/entites';
import type { FiltreDemandes } from '../domaine/ports';
import type {
  DepotAbonnements,
  DepotFormules,
  DepotInscriptionsPassage,
  DepotZonesDemandees,
  EcritureDemandes,
  LectureCollectesDemande,
  LectureDemandes,
  LectureImpayes,
  LecturePassagesDemande,
  LectureQuartiersDemande,
  NotificateurDemande,
} from '../domaine/ports';

/* ---------------------------------------------------------------------------
 * Adaptateurs Prisma du module Demande et abonnement.
 * Les lectures étroites sur les tables des autres modules (impayés, collectes,
 * passages) évitent toute dépendance circulaire : interfaces ici, SQL partagé.
 * ------------------------------------------------------------------------- */

interface LigneDemande {
  id: string;
  menageId: string;
  domicileId: string;
  quartierId: string;
  type: string;
  creneauDebut: Date;
  creneauFin: Date;
  immediate: boolean;
  quantiteEstimee: number;
  montant: number;
  grilleVersion: number;
  statut: string;
  diffusee: boolean;
  collecteurId: string | null;
  creeLe: Date;
  realiseeLe: Date | null;
}

function versDemande(ligne: LigneDemande): DemandeCollecte {
  return new DemandeCollecte(
    ligne.id,
    ligne.menageId,
    ligne.domicileId,
    ligne.quartierId,
    ligne.type as DemandeCollecte['type'],
    Creneau.creer(ligne.creneauDebut, ligne.creneauFin, { maintenant: () => new Date(0) }),
    ligne.immediate,
    ligne.quantiteEstimee,
    Montant.creer(ligne.montant),
    ligne.grilleVersion,
    ligne.statut as DemandeCollecte['statut'],
    ligne.diffusee,
    ligne.collecteurId,
    ligne.creeLe,
    ligne.realiseeLe,
  );
}

function versLigne(demande: DemandeCollecte): LigneDemande {
  return {
    id: demande.id,
    menageId: demande.menageId,
    domicileId: demande.domicileId,
    quartierId: demande.quartierId,
    type: demande.type,
    creneauDebut: demande.lireCreneau().debut,
    creneauFin: demande.lireCreneau().fin,
    immediate: demande.immediate,
    quantiteEstimee: demande.lireQuantiteEstimee(),
    montant: demande.lireMontant().valeur,
    grilleVersion: demande.grilleVersion,
    statut: demande.lireStatut(),
    diffusee: demande.estDiffuseeAuxCollecteurs(),
    collecteurId: demande.lireCollecteurId(),
    creeLe: demande.creeLe,
    realiseeLe: demande.lireRealiseeLe(),
  };
}

interface DepotBrutDemandes {
  findUnique(args: { where: { id: string } }): Promise<LigneDemande | null>;
  findMany(args?: { where?: Record<string, unknown> }): Promise<LigneDemande[]>;
  upsert(args: { where: { id: string }; create: LigneDemande; update: LigneDemande }): Promise<LigneDemande>;
}

@Injectable()
export class DepotDemandesPrisma implements LectureDemandes, EcritureDemandes {
  constructor(@Inject(PRISMA) private readonly prisma: { demande: DepotBrutDemandes }) {}

  async parId(id: string) {
    const ligne = await this.prisma.demande.findUnique({ where: { id } });
    return ligne ? versDemande(ligne) : null;
  }

  async lister(filtre?: FiltreDemandes) {
    const lignes = await this.prisma.demande.findMany({
      where: {
        ...(filtre?.statut ? { statut: filtre.statut } : {}),
        ...(filtre?.quartierId ? { quartierId: filtre.quartierId } : {}),
        ...(filtre?.menageId ? { menageId: filtre.menageId } : {}),
        ...(filtre?.collecteurId ? { collecteurId: filtre.collecteurId } : {}),
      },
    });
    return lignes
      .sort((a, b) => b.creeLe.getTime() - a.creeLe.getTime())
      .map(versDemande);
  }

  async enAttentePonctuelles(menageId: string) {
    const lignes = await this.prisma.demande.findMany({
      where: { menageId, statut: 'EN_ATTENTE', type: 'PONCTUELLE' },
    });
    return lignes.length;
  }

  async enregistrer(demande: DemandeCollecte) {
    const ligne = versLigne(demande);
    await this.prisma.demande.upsert({
      where: { id: ligne.id },
      create: ligne,
      update: ligne,
    });
  }
}

interface LigneAbonnement {
  id: string;
  menageId: string;
  domicileId: string;
  formule: {
    id: string;
    code: string;
    libelle: string;
    periodicite: string;
    collectesIncluses: number;
    prix: number;
  };
  debut: Date;
  fin: Date;
  statut: string;
  collectesRestantes: number;
}

@Injectable()
export class DepotAbonnementsPrisma implements DepotAbonnements {
  constructor(@Inject(PRISMA) private readonly prisma: { abonnement: DepotBrutAbonnements }) {}

  async enregistrer(abonnement: Abonnement) {
    await this.prisma.abonnement.upsert({
      where: { id: abonnement.id },
      create: {
        id: abonnement.id,
        menageId: abonnement.menageId,
        domicileId: abonnement.domicileId,
        formule: this.versFormuleLigne(abonnement.formule),
        debut: abonnement.debut,
        fin: abonnement.lireFin(),
        statut: abonnement.lireStatut(),
        collectesRestantes: abonnement.lireCollectesRestantes(),
      },
      update: {
        fin: abonnement.lireFin(),
        statut: abonnement.lireStatut(),
        collectesRestantes: abonnement.lireCollectesRestantes(),
      },
    });
  }

  async parId(id: string) {
    const ligne = await this.prisma.abonnement.findUnique({ where: { id } });
    return ligne ? versAbonnement(ligne) : null;
  }

  async parMenage(menageId: string) {
    const lignes = await this.prisma.abonnement.findMany({ where: { menageId } });
    return lignes.map(versAbonnement);
  }

  async actifPourDomicile(domicileId: string) {
    const lignes = await this.prisma.abonnement.findMany({
      where: { domicileId, statut: 'ACTIF' },
    });
    return (
      lignes
        .map(versAbonnement)
        .find((a) => a.lireCollectesRestantes() > 0 && a.lireFin() > new Date()) ?? null
    );
  }

  private versFormuleLigne(formule: Formule) {
    return {
      id: formule.id,
      code: formule.code,
      libelle: formule.libelle,
      periodicite: formule.periodicite,
      collectesIncluses: formule.collectesIncluses,
      prix: formule.prix.valeur,
    };
  }
}

interface DepotBrutAbonnements {
  findUnique(args: { where: { id: string } }): Promise<LigneAbonnement | null>;
  findMany(args?: { where?: Record<string, unknown> }): Promise<LigneAbonnement[]>;
  upsert(args: {
    where: { id: string };
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }): Promise<LigneAbonnement>;
}

function versAbonnement(ligne: LigneAbonnement): Abonnement {
  return new Abonnement(
    ligne.id,
    ligne.menageId,
    ligne.domicileId,
    new Formule(
      ligne.formule.id,
      ligne.formule.code,
      ligne.formule.libelle,
      ligne.formule.periodicite as Formule['periodicite'],
      ligne.formule.collectesIncluses,
      Montant.creer(ligne.formule.prix),
    ),
    ligne.debut,
    ligne.fin,
    ligne.statut as Abonnement['statut'],
    ligne.collectesRestantes,
  );
}

@Injectable()
export class DepotFormulesPrisma implements DepotFormules {
  constructor(@Inject(PRISMA) private readonly prisma: { formule: DepotBrutFormules }) {}

  async lister() {
    const lignes = await this.prisma.formule.findMany({});
    return lignes.map(versFormule);
  }

  async parId(id: string) {
    const ligne = await this.prisma.formule.findUnique({ where: { id } });
    return ligne ? versFormule(ligne) : null;
  }
}

interface LigneFormule {
  id: string;
  code: string;
  libelle: string;
  periodicite: string;
  collectesIncluses: number;
  prix: number;
}

interface DepotBrutFormules {
  findMany(args?: { where?: Record<string, unknown> }): Promise<LigneFormule[]>;
  findUnique(args: { where: { id: string } }): Promise<LigneFormule | null>;
}

function versFormule(ligne: LigneFormule): Formule {
  return new Formule(
    ligne.id,
    ligne.code,
    ligne.libelle,
    ligne.periodicite as Formule['periodicite'],
    ligne.collectesIncluses,
    Montant.creer(ligne.prix),
  );
}

@Injectable()
export class DepotZonesDemandeesPrisma implements DepotZonesDemandees {
  constructor(@Inject(PRISMA) private readonly prisma: { zoneDemandee: DepotBrutZone }) {}

  async enregistrer(entree: {
    position?: { latitude: number; longitude: number };
    quartierId?: string;
    horodatage: Date;
  }) {
    await this.prisma.zoneDemandee.create({
      data: {
        id: `zon_${entree.horodatage.getTime()}_${Math.floor(Math.random() * 1e6)}`,
        latitude: entree.position?.latitude ?? null,
        longitude: entree.position?.longitude ?? null,
        quartierId: entree.quartierId ?? null,
        horodatage: entree.horodatage,
        traitee: false,
      },
    });
  }
}

interface DepotBrutZone {
  create(args: { data: Record<string, unknown> }): Promise<unknown>;
}

@Injectable()
export class DepotInscriptionsPassagePrisma implements DepotInscriptionsPassage {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: { inscriptionPassage: DepotBrutInscriptions },
  ) {}

  async enregistrer(menageId: string, passageId: string) {
    await this.prisma.inscriptionPassage.create({
      data: { menageId, passageId, date: new Date() },
    });
  }

  async parMenage(menageId: string) {
    const lignes = await this.prisma.inscriptionPassage.findMany({ where: { menageId } });
    return lignes.map((ligne) => ligne.passageId);
  }
}

interface DepotBrutInscriptions {
  create(args: { data: Record<string, unknown> }): Promise<unknown>;
  findMany(args?: { where?: { menageId?: string } }): Promise<{ passageId: string }[]>;
}

/** Quartier contenant une position + « paiement après service » du quartier. */
@Injectable()
export class AdaptateurQuartiersDemande implements LectureQuartiersDemande {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: {
      quartier: {
        findMany(args?: { where?: Record<string, unknown> }): Promise<
          Array<{
            id: string;
            nom: string;
            ouvertAuService: boolean;
            paiementApresService: boolean;
            limites: { coordinates: number[][][] };
          }>
        >;
        findUnique(args: { where: { id: string } }): Promise<{ nom: string } | null>;
      };
    },
    @Inject(SERVICE_GEOMETRIE) private readonly geometrie: Geometrie,
  ) {}

  async quartierContenant(position: { latitude: number; longitude: number }) {
    const quartiers = await this.prisma.quartier.findMany();
    for (const quartier of quartiers) {
      const anneau = quartier.limites?.coordinates?.[0];
      if (
        anneau &&
        this.geometrie.pointDansPolygone(position.latitude, position.longitude, anneau)
      ) {
        return { id: quartier.id, nom: quartier.nom, ouvert: quartier.ouvertAuService };
      }
    }
    return null;
  }

  async paiementApresService(quartierId: string) {
    const quartiers = await this.prisma.quartier.findMany({ where: { id: quartierId } });
    return quartiers[0]?.paiementApresService ?? false;
  }

  async nomDuQuartier(quartierId: string) {
    const quartier = await this.prisma.quartier.findUnique({ where: { id: quartierId } });
    return quartier?.nom ?? null;
  }
}

/** Impayés bloquants — lecture étroite sur la table des paiements. */
@Injectable()
export class AdaptateurImpayes implements LectureImpayes {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: { paiement: { findMany(args?: { where?: Record<string, unknown> }): Promise<Array<{ montant: number }>> } },
  ) {}

  async impayesBloquants(menageId: string) {
    return this.prisma.paiement.findMany({ where: { menageId, statut: 'ECHOUE' } });
  }
}

/** Collecte d'une demande — lecture étroite sur la table des collectes. */
@Injectable()
export class AdaptateurCollectesDemande implements LectureCollectesDemande {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: { collecte: { findUnique(args: { where: { demandeId: string } }): Promise<{ codeConfirmation: string; confirmee: boolean; horodatage: Date } | null> } },
  ) {}

  async parDemande(demandeId: string) {
    return this.prisma.collecte.findUnique({ where: { demandeId } });
  }
}

/** Calendrier du quartier — lecture étroite sur la table des passages planifiés. */
@Injectable()
export class AdaptateurPassagesDemande implements LecturePassagesDemande {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: { passage: { findMany(args?: { where?: Record<string, unknown> }): Promise<Array<{ id: string; date: Date; plage: string; statut: string }>> } },
  ) {}

  async publiesParQuartier(quartierId: string) {
    const lignes = await this.prisma.passage.findMany({
      where: { quartierId, statut: { in: ['PUBLIE', 'EN_COURS', 'TERMINE'] } },
    });
    return lignes
      .sort((a, b) => a.date.getTime() - b.date.getTime())
      .map((ligne) => ({
        passageId: ligne.id,
        date: ligne.date,
        plage: ligne.plage,
        statut: ligne.statut,
      }));
  }
}

/** Notifie les collecteurs disponibles du quartier (règle n° 4). */
@Injectable()
export class NotificateurCollecteurs implements NotificateurDemande {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: { utilisateur: { findMany(args?: { where?: Record<string, unknown> }): Promise<Array<{ id: string; telephone: string; prefNotification: string | null; disponible: boolean | null; quartierId: string | null }>> } },
    @Inject(SERVICE_NOTIFICATION) private readonly notification: ServiceNotification,
  ) {}

  async notifierCollecteursDisponibles(quartierId: string, resume: {
    demandeId: string;
    quartierNom: string;
    creneau: string;
    quantite: number;
  }) {
    const collecteurs = await this.prisma.utilisateur.findMany({
      where: { role: 'COLLECTEUR', disponible: true, quartierId },
    });
    for (const collecteur of collecteurs) {
      await this.notification.envoyer(
        {
          id: collecteur.id,
          telephone: collecteur.telephone,
          canalPrefere: (collecteur.prefNotification as 'PUSH' | 'SMS' | 'AUCUNE') ?? 'SMS',
        },
        {
          titre: 'Nouvelle mission disponible',
          corps: `${resume.quartierNom} — ${resume.quantite} sac(s), créneau ${resume.creneau}`,
        },
      );
    }
  }
}
