import { Inject, Injectable } from '@nestjs/common';
import { Position, Telephone } from '@ecocollecte/noyau';
import { PRISMA } from '../../../commun/prisma.module';
import type { Geometrie } from '../../../transverses/geolocalisation/domaine/geometrie';
import { SERVICE_GEOMETRIE } from '../../../transverses/geolocalisation/domaine/ports';
import type { Domicile, Utilisateur } from '../domaine/entites';
import { Administrateur, Collecteur, Domicile as DomicileClasse, Menage, Operateur } from '../domaine/entites';
import type {
  DepotDomiciles,
  EcritureUtilisateurs,
  LectureUtilisateurs,
  ResolveurQuartiers,
} from '../domaine/ports';

/* ---------------------------------------------------------------------------
 * Adaptateurs Prisma du module Identité : persistance des utilisateurs et
 * domiciles, résolution du quartier contenant une position.
 *
 * L'appartenance à un quartier est calculée ici par lancer de rayon (repli
 * déterministe et testable) ; les requêtes spatiales brutes de l'exploitation
 * utilisent PostGIS. Les deux calculs sont équivalents.
 * ------------------------------------------------------------------------- */

interface LigneUtilisateur {
  id: string;
  nom: string;
  telephone: string;
  motDePasseHache: string;
  role: 'MENAGE' | 'COLLECTEUR' | 'OPERATEUR' | 'ADMINISTRATEUR';
  statut: 'EN_ATTENTE' | 'ACTIF' | 'SUSPENDU';
  creeLe: Date;
  prefNotification?: string | null;
  disponible?: boolean | null;
  capaciteJour?: number | null;
  noteMoyenne?: number | null;
  quartierId?: string | null;
  raisonSociale?: string | null;
  quartierIds?: unknown;
  niveau?: string | null;
}

interface DepotBrutUtilisateur {
  findUnique(args: { where: { id?: string; telephone?: string } }): Promise<LigneUtilisateur | null>;
  findMany(args: { where?: { role?: string } }): Promise<LigneUtilisateur[]>;
  create(args: { data: LigneUtilisateur }): Promise<LigneUtilisateur>;
  update(args: { where: { id: string }; data: Partial<LigneUtilisateur> }): Promise<LigneUtilisateur>;
}

@Injectable()
export class DepotUtilisateursPrisma implements LectureUtilisateurs, EcritureUtilisateurs {
  constructor(@Inject(PRISMA) private readonly prisma: { utilisateur: DepotBrutUtilisateur }) {}

  async parTelephone(telephone: Telephone) {
    const ligne = await this.prisma.utilisateur.findUnique({
      where: { telephone: telephone.valeur },
    });
    return ligne ? versEntite(ligne) : null;
  }

  async parId(id: string) {
    const ligne = await this.prisma.utilisateur.findUnique({ where: { id } });
    return ligne ? versEntite(ligne) : null;
  }

  async listerParRole(role: LigneUtilisateur['role']) {
    const lignes = await this.prisma.utilisateur.findMany({ where: { role } });
    return lignes.map(versEntite);
  }

  async creer(utilisateur: Utilisateur) {
    await this.prisma.utilisateur.create({ data: versLigne(utilisateur) });
  }

  async enregistrer(utilisateur: Utilisateur) {
    await this.prisma.utilisateur.update({
      where: { id: utilisateur.id },
      data: versLigne(utilisateur),
    });
  }
}

/** Ligne de persistance : champs communs + champs propres au rôle. */
function versLigne(utilisateur: Utilisateur): LigneUtilisateur {
  const brut = utilisateur.versDonnees();
  return {
    id: brut.id,
    nom: brut.nom,
    telephone: brut.telephone,
    motDePasseHache: utilisateur.lireEmpreinte(),
    role: brut.role,
    statut: brut.statut,
    creeLe: brut.creeLe,
    ...(brut.champsRole as Record<string, unknown>),
  } as LigneUtilisateur;
}

/** Reconstitue l'entité du domaine à partir d'une ligne de persistance. */
function versEntite(ligne: LigneUtilisateur): Utilisateur {
  const telephone = Telephone.creer(ligne.telephone);
  switch (ligne.role) {
    case 'MENAGE':
      return new Menage(
        ligne.id,
        ligne.nom,
        telephone,
        ligne.motDePasseHache,
        ligne.statut,
        ligne.creeLe,
        (ligne.prefNotification as 'PUSH' | 'SMS' | 'AUCUNE') ?? 'SMS',
      );
    case 'COLLECTEUR':
      return new Collecteur(
        ligne.id,
        ligne.nom,
        telephone,
        ligne.motDePasseHache,
        ligne.statut,
        ligne.creeLe,
        ligne.disponible ?? false,
        ligne.capaciteJour ?? 8,
        ligne.noteMoyenne ?? 0,
        ligne.quartierId ?? '',
      );
    case 'OPERATEUR':
      return new Operateur(
        ligne.id,
        ligne.nom,
        telephone,
        ligne.motDePasseHache,
        ligne.statut,
        ligne.creeLe,
        ligne.raisonSociale ?? '',
        Array.isArray(ligne.quartierIds) ? (ligne.quartierIds as string[]) : [],
      );
    case 'ADMINISTRATEUR':
      return new Administrateur(
        ligne.id,
        ligne.nom,
        telephone,
        ligne.motDePasseHache,
        ligne.statut,
        ligne.creeLe,
        (ligne.niveau as 'STANDARD' | 'SENIOR') ?? 'STANDARD',
      );
  }
}

interface LigneDomicile {
  id: string;
  menageId: string;
  latitude: number;
  longitude: number;
  precision: number;
  repereAcces: string;
  quartierId: string;
  pointRemise?: { libelle: string; latitude: number; longitude: number } | null;
}

interface DepotBrutDomicile {
  upsert(args: {
    where: { id: string };
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }): Promise<unknown>;
  findMany(args?: { where?: { menageId?: string } }): Promise<LigneDomicile[]>;
  findUnique(args: { where: { id: string } }): Promise<LigneDomicile | null>;
}

@Injectable()
export class DepotDomicilesPrisma implements DepotDomiciles {
  constructor(@Inject(PRISMA) private readonly prisma: { domicile: DepotBrutDomicile }) {}

  async enregistrer(domicile: Domicile): Promise<void> {
    const donnees = domicile.versDonnees();
    const commune = {
      latitude: donnees.position.latitude,
      longitude: donnees.position.longitude,
      precision: donnees.position.precision,
      repereAcces: donnees.repereAcces,
      quartierId: donnees.quartierId,
    };
    await this.prisma.domicile.upsert({
      where: { id: donnees.id },
      create: {
        id: donnees.id,
        menageId: donnees.menageId,
        ...commune,
        pointRemise: donnees.pointRemise ?? undefined,
      },
      update: {
        ...commune,
        pointRemise: donnees.pointRemise ?? undefined,
      },
    });
  }

  async parMenage(menageId: string): Promise<Domicile[]> {
    const lignes = await this.prisma.domicile.findMany({ where: { menageId } });
    return lignes.map(versDomicile);
  }

  async parId(id: string): Promise<Domicile | null> {
    const ligne = await this.prisma.domicile.findUnique({ where: { id } });
    return ligne ? versDomicile(ligne) : null;
  }
}

function versDomicile(ligne: LigneDomicile): Domicile {
  const position = Position.creer(ligne.latitude, ligne.longitude, ligne.precision, {
    confirmePrecisionFaible: true,
  });
  return DomicileClasse.creer(
    ligne.id,
    ligne.menageId,
    position,
    ligne.repereAcces,
    ligne.quartierId,
    ligne.pointRemise
      ? {
          libelle: ligne.pointRemise.libelle,
          position: Position.creer(
            ligne.pointRemise.latitude,
            ligne.pointRemise.longitude,
            ligne.precision,
            { confirmePrecisionFaible: true },
          ),
        }
      : undefined,
  );
}

/** Résolution du quartier contenant une position — port de l'identité. */
@Injectable()
export class AdaptateurQuartiersIdentite implements ResolveurQuartiers {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: {
      quartier: {
        findUnique(args: { where: { id: string } }): Promise<{ id: string; nom: string } | null>;
        findMany(args?: {
          where?: Record<string, unknown>;
        }): Promise<
          Array<{
            id: string;
            nom: string;
            ouvertAuService: boolean;
            limites: { coordinates: number[][][] };
          }>
        >;
      };
    },
    @Inject(SERVICE_GEOMETRIE) private readonly geometrie: Geometrie,
  ) {}

  async quartierContenant(position: { latitude: number; longitude: number }) {
    const quartiers = await this.prisma.quartier.findMany();
    return this.trouver(quartiers, position, false);
  }

  async quartierOuvertContenant(position: { latitude: number; longitude: number }) {
    const quartiers = await this.prisma.quartier.findMany({ where: { ouvertAuService: true } });
    return this.trouver(quartiers, position, true);
  }

  async nomDuQuartier(quartierId: string): Promise<string | null> {
    const quartier = await this.prisma.quartier.findUnique({ where: { id: quartierId } });
    return quartier?.nom ?? null;
  }

  private trouver(
    quartiers: Array<{
      id: string;
      nom: string;
      ouvertAuService: boolean;
      limites: { coordinates: number[][][] };
    }>,
    position: { latitude: number; longitude: number },
    exigerOuvert: boolean,
  ): { id: string; nom: string } | null {
    for (const quartier of quartiers) {
      if (exigerOuvert && !quartier.ouvertAuService) {
        continue;
      }
      const anneau = quartier.limites?.coordinates?.[0];
      if (
        anneau &&
        this.geometrie.pointDansPolygone(position.latitude, position.longitude, anneau)
      ) {
        return { id: quartier.id, nom: quartier.nom };
      }
    }
    return null;
  }
}
