import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { AccesRefuse, ErreurMetier, Introuvable, Montant, Telephone } from '@ecocollecte/noyau';
import { InitiationPaiementSchema, RappelOperateurSchema } from '@ecocollecte/contrats';
import type { OperationPointsDTO, PaiementDTO, RecompenseDTO } from '@ecocollecte/contrats';
import { valider } from '../../../commun/valider';
import { GardeJeton, UtilisateurCourant } from '../../../commun/garde';
import {
  ConsulterHistoriquePoints,
  EncaisserDemande,
  ReconcilierRappel,
  UtiliserRecompense,
} from '../application/cas-utilisation';
import {
  DEPOT_RECOMPENSES,
  LECTURE_DEMANDES_PAIEMENT,
  LECTURE_MENAGES_PAIEMENT,
  LECTURE_PAIEMENTS,
} from '../domaine/ports';
import type {
  DepotRecompenses,
  LectureDemandesPaiement,
  LectureMenagesPaiement,
  LecturePaiements,
} from '../domaine/ports';
import type { Paiement } from '../domaine/entites';

/* ---------------------------------------------------------------------------
 * Contrôleurs du module Paiement et récompenses : UC-09 à UC-11 + webhook.
 * ------------------------------------------------------------------------- */

@Controller('paiements')
export class ControleurPaiements {
  constructor(
    private readonly encaisserDemande: EncaisserDemande,
    private readonly reconciliation: ReconcilierRappel,
    @Inject(LECTURE_PAIEMENTS) private readonly paiements: LecturePaiements,
    @Inject(LECTURE_DEMANDES_PAIEMENT) private readonly demandes: LectureDemandesPaiement,
    @Inject(LECTURE_MENAGES_PAIEMENT) private readonly menages: LectureMenagesPaiement,
  ) {}

  /** POST /paiements — initie le paiement d'une demande payable à l'unité. */
  @Post()
  @UseGuards(GardeJeton)
  async creer(@UtilisateurCourant() courant: { id: string; role: string }, @Body() corps: unknown) {
    const donnees = valider(InitiationPaiementSchema, corps);
    if (donnees.abonnementId) {
      throw new ErreurMetier(
        'VALIDATION_INVALIDE',
        "Le paiement d'un abonnement s'initie avec la souscription (POST /abonnements).",
      );
    }
    if (!donnees.demandeId) {
      throw new ErreurMetier('VALIDATION_INVALIDE', 'demandeId requis pour un paiement à l’unité.');
    }
    const demande = await this.demandes.parId(donnees.demandeId);
    if (!demande) {
      throw new Introuvable('Demande');
    }
    if (demande.menageId !== courant.id) {
      throw new AccesRefuse();
    }
    const menage = await this.menages.menageParId(courant.id);
    const paiement = await this.encaisserDemande.executer(
      { id: courant.id, telephone: Telephone.creer(menage?.telephone ?? '600000000') },
      { id: demande.id, montant: Montant.creer(demande.montant) },
      donnees.moyen,
    );
    return { donnees: versPaiementDTO(paiement) };
  }

  /** GET /paiements/:id — consultation (ménage propriétaire). */
  @Get(':id')
  @UseGuards(GardeJeton)
  async consulter(@UtilisateurCourant() courant: { id: string }, @Param('id') id: string) {
    const paiement = await this.paiements.parId(id);
    if (!paiement || paiement.menageId !== courant.id) {
      throw new Introuvable('Paiement');
    }
    return { donnees: versPaiementDTO(paiement) };
  }

  /**
   * POST /paiements/rappel — webhook opérateur.
   * Également le point d'entrée qu'emprunte la passerelle simulée : le code de
   * réconciliation est réellement exercé, comme avec un opérateur réel.
   */
  @Post('rappel')
  async rappel(@Body() corps: unknown) {
    const donnees = valider(RappelOperateurSchema, corps);
    const resultat = await this.reconciliation.executer({
      reference: donnees.reference,
      statut: donnees.statut,
      details: donnees.details,
    });
    return { donnees: resultat };
  }
}

@Controller('recompenses')
@UseGuards(GardeJeton)
export class ControleurRecompenses {
  constructor(
    @Inject(DEPOT_RECOMPENSES) private readonly depot: DepotRecompenses,
    private readonly utiliserRecompense: UtiliserRecompense,
  ) {}

  /** GET /recompenses — catalogue. */
  @Get()
  async lister() {
    const recompenses = await this.depot.lister();
    return {
      donnees: recompenses.map<RecompenseDTO>((r) => ({
        code: r.code,
        libelle: r.libelle,
        coutPoints: r.coutPoints,
        type: r.type,
        stock: r.lireStock(),
      })),
    };
  }

  /** POST /recompenses/:code/utiliser — UC-11. */
  @Post(':code/utiliser')
  async utiliser(@UtilisateurCourant() courant: { id: string }, @Param('code') code: string) {
    const resultat = await this.utiliserRecompense.executer(courant.id, code);
    return { donnees: resultat };
  }
}

@Controller('points')
@UseGuards(GardeJeton)
export class ControleurPoints {
  constructor(private readonly historique: ConsulterHistoriquePoints) {}

  /** GET /points/historique — UC-10. */
  @Get('historique')
  async consulter(@UtilisateurCourant() courant: { id: string }) {
    const operations = await this.historique.executer(courant.id);
    return {
      donnees: operations.map<OperationPointsDTO>((operation) => ({
        id: operation.id,
        sens: operation.sens,
        points: operation.points,
        motif: operation.motif,
        date: operation.date.toISOString(),
      })),
    };
  }
}

function versPaiementDTO(paiement: Paiement): PaiementDTO {
  const recu = paiement.produireRecu();
  return {
    id: paiement.id,
    menageId: paiement.menageId,
    demandeId: paiement.demandeId ?? undefined,
    abonnementId: paiement.abonnementId ?? undefined,
    montant: paiement.montant.valeur,
    moyen: paiement.moyen,
    reference: paiement.reference.valeur,
    statut: paiement.lireStatut(),
    horodatage: paiement.horodatage.toISOString(),
    // Le reçu relu depuis la colonne JSON porte une date sérialisée : on la normalise.
    recu: recu ? { numero: recu.numero, emisLe: new Date(recu.emisLe).toISOString() } : undefined,
  };
}
