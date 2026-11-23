import { Inject, Injectable } from '@nestjs/common';
import { PRISMA } from '../../../commun/prisma.module';
import { SERVICE_HACHAGE } from '../../identite/domaine/ports';
import type { ServiceHachage } from '../../identite/domaine/ports';
import { Quartier } from '../domaine/entites';
import type {
  DepotParametres,
  DepotQuartiers,
  DepotSauvegardes,
  GestionComptes,
  ServiceSauvegarde,
} from '../domaine/ports';

/* Adaptateurs Prisma du module Administration. */

@Injectable()
export class DepotQuartiersPrisma implements DepotQuartiers {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: {
      quartier: {
        findUnique(args: { where: { id: string } }): Promise<LigneQuartier | null>;
        findMany(args?: { where?: Record<string, unknown> }): Promise<LigneQuartier[]>;
        upsert(args: { where: { id: string }; create: Record<string, unknown>; update: Record<string, unknown> }): Promise<LigneQuartier>;
      };
      zoneDemandee: { findMany(args?: { where?: Record<string, unknown> }): Promise<Array<{ latitude: number | null; longitude: number | null; quartierId: string | null; horodatage: Date }>> };
    },
  ) {}

  async enregistrer(quartier: Quartier) {
    const donnees = quartier.versDonnees();
    await this.prisma.quartier.upsert({
      where: { id: donnees.id },
      create: donnees,
      update: donnees,
    });
  }

  async parId(id: string) {
    const ligne = await this.prisma.quartier.findUnique({ where: { id } });
    return ligne ? versQuartier(ligne) : null;
  }

  async lister() {
    const lignes = await this.prisma.quartier.findMany({});
    return lignes.map(versQuartier);
  }

  async zonesDemandees() {
    return this.prisma.zoneDemandee.findMany({});
  }
}

interface LigneQuartier {
  id: string;
  nom: string;
  limites: { type: 'Polygon'; coordinates: number[][][] };
  ouvertAuService: boolean;
  paiementApresService: boolean;
  operateurId: string | null;
}

function versQuartier(ligne: LigneQuartier): Quartier {
  const quartier = Quartier.creer(ligne.id, ligne.nom, ligne.limites);
  if (ligne.ouvertAuService) {
    quartier.ouvrir();
  }
  if (ligne.paiementApresService) {
    quartier.basculerPaiementApresService(true);
  }
  if (ligne.operateurId) {
    quartier.attribuerOperateur(ligne.operateurId);
  }
  return quartier;
}

@Injectable()
export class DepotParametresPrisma implements DepotParametres {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: { parametre: { findUnique(args: { where: { cle: string } }): Promise<{ cle: string; valeur: unknown } | null>; findMany(): Promise<Array<{ cle: string; valeur: unknown }>>; upsert(args: { where: { cle: string }; create: Record<string, unknown>; update: Record<string, unknown> }): Promise<unknown> } },
  ) {}

  async lire<T>(cle: string): Promise<T | null> {
    const ligne = await this.prisma.parametre.findUnique({ where: { cle } });
    return (ligne?.valeur as T) ?? null;
  }

  async ecrire(cle: string, valeur: unknown) {
    await this.prisma.parametre.upsert({
      where: { cle },
      create: { cle, valeur },
      update: { valeur },
    });
  }

  async tout() {
    const lignes = await this.prisma.parametre.findMany();
    return Object.fromEntries(lignes.map((ligne) => [ligne.cle, ligne.valeur]));
  }
}

@Injectable()
export class AdaptateurComptesPrisma implements GestionComptes {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: {
      utilisateur: {
        create(args: { data: Record<string, unknown> }): Promise<{ id: string }>;
        update(args: { where: { id: string }; data: Record<string, unknown> }): Promise<{ id: string }>;
        findMany(args?: { where?: Record<string, unknown> }): Promise<Array<{ id: string; nom: string; telephone: string; role: string; statut: string }>>;
      };
    },
    @Inject(SERVICE_HACHAGE) private readonly hachage: ServiceHachage,
  ) {}

  async creer(donnees: {
    nom: string;
    telephone: string;
    role: 'MENAGE' | 'COLLECTEUR' | 'OPERATEUR' | 'ADMINISTRATEUR';
    motDePasseHache: string;
    quartierId?: string;
    raisonSociale?: string;
    niveau?: 'STANDARD' | 'SENIOR';
  }) {
    const cree = await this.prisma.utilisateur.create({
      data: {
        id: `${donnees.role.slice(0, 3).toLowerCase()}_${Math.random().toString(36).slice(2, 10)}`,
        nom: donnees.nom,
        telephone: donnees.telephone,
        motDePasseHache: donnees.motDePasseHache,
        role: donnees.role,
        statut: 'ACTIF',
        creeLe: new Date(),
        prefNotification: 'SMS',
        disponible: false,
        capaciteJour: 8,
        noteMoyenne: 0,
        quartierId: donnees.quartierId ?? null,
        raisonSociale: donnees.raisonSociale ?? null,
        niveau: donnees.niveau ?? null,
      },
    });
    return cree.id;
  }

  async changerStatut(id: string, statut: 'ACTIF' | 'SUSPENDU') {
    await this.prisma.utilisateur.update({ where: { id }, data: { statut } });
    return true;
  }

  async lister(role?: string) {
    return this.prisma.utilisateur.findMany(role ? { where: { role } } : {});
  }
}

/** UC-24 — sauvegarde simulée : l'outil physique (pg_dump) est documenté. */
@Injectable()
export class ServiceSauvegardeSimule implements ServiceSauvegarde {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: { sauvegarde: { create(args: { data: Record<string, unknown> }): Promise<unknown> } },
  ) {}

  async lancer(): Promise<{ id: string; statut: 'TERMINEE' | 'EN_COURS' | 'ECHEC'; tailleMo: number }> {
    // En production : pg_dump encodé vers le stockage objet (voir docs/guide-demarrage.md).
    const emisLe = new Date();
    const id = `sau_${emisLe.getTime()}`;
    await this.prisma.sauvegarde.create({
      data: { id, emisLe, tailleMo: 1, statut: 'TERMINEE' },
    });
    return { id, statut: 'TERMINEE', tailleMo: 1 };
  }
}

@Injectable()
export class DepotSauvegardesPrisma implements DepotSauvegardes {
  constructor(
    @Inject(PRISMA)
    private readonly prisma: { sauvegarde: { findMany(): Promise<Array<{ id: string; emisLe: Date; tailleMo: number; statut: string }>> } },
  ) {}

  async enregistrer(entree: { id: string; emisLe: Date; tailleMo: number; statut: string }) {
    // Enregistrées par le service de sauvegarde.
    void entree;
  }

  async lister() {
    const lignes = await this.prisma.sauvegarde.findMany();
    return lignes.sort((a, b) => b.emisLe.getTime() - a.emisLe.getTime()).slice(0, 20);
  }
}
