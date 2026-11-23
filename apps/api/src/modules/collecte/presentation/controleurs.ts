import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common';
import { AccesRefuse } from '@ecocollecte/noyau';
import {
  AcceptationMissionSchema,
  BasculeDisponibiliteSchema,
  EnregistrementCollecteSchema,
  EvaluationSchema,
  SignalementDifficulteSchema,
} from '@ecocollecte/contrats';
import type { CollecteDTO, DifficulteDTO, MissionDTO } from '@ecocollecte/contrats';
import { valider } from '../../../commun/valider';
import { GardeJeton, UtilisateurCourant } from '../../../commun/garde';
import { SERVICE_CARTOGRAPHIE } from '../../../transverses/geolocalisation/domaine/ports';
import type { ServiceCartographie } from '../../../transverses/geolocalisation/domaine/ports';
import {
  AccepterMission,
  BasculerDisponibilite,
  ConsulterMissions,
  ConsulterPerformances,
  EnregistrerCollecte,
  EvaluerCollecte,
  RefuserMission,
  SignalerDifficulte,
} from '../application/cas-utilisation';
import type { Collecte, Difficulte } from '../domaine/entites';

/* ---------------------------------------------------------------------------
 * Contrôleurs du module Collecte terrain — UC-12 à UC-15 + évaluation (UC-08).
 * ------------------------------------------------------------------------- */

@Controller('collecteurs')
@UseGuards(GardeJeton)
export class ControleurCollecteurs {
  constructor(
    private readonly basculerDisponibilite: BasculerDisponibilite,
    private readonly consulterMissions: ConsulterMissions,
    private readonly consulterPerformances: ConsulterPerformances,
  ) {}

  /** POST /collecteurs/moi/disponibilite — UC-12. */
  @Post('moi/disponibilite')
  async disponibilite(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'COLLECTEUR') {
      throw new AccesRefuse();
    }
    const donnees = valider(BasculeDisponibiliteSchema, corps);
    return { donnees: await this.basculerDisponibilite.executer(courant.id, donnees.disponible) };
  }

  /** GET /collecteurs/moi/missions — UC-13 (tri créneau puis proximité). */
  @Get('moi/missions')
  async missions(@UtilisateurCourant() courant: { id: string; role: string }) {
    if (courant.role !== 'COLLECTEUR') {
      throw new AccesRefuse();
    }
    const missions = await this.consulterMissions.executer(courant.id);
    return { donnees: missions.map<MissionDTO>((m) => ({ ...m })) };
  }

  /** GET /collecteurs/moi/performances — fin de tournée. */
  @Get('moi/performances')
  async performances(@UtilisateurCourant() courant: { id: string; role: string }) {
    if (courant.role !== 'COLLECTEUR') {
      throw new AccesRefuse();
    }
    return { donnees: await this.consulterPerformances.executer(courant.id) };
  }
}

@Controller('missions')
@UseGuards(GardeJeton)
export class ControleurMissions {
  constructor(
    private readonly accepterMission: AccepterMission,
    private readonly refuserMission: RefuserMission,
    private readonly enregistrerCollecte: EnregistrerCollecte,
    private readonly signalerDifficulte: SignalerDifficulte,
    @Inject(SERVICE_CARTOGRAPHIE) private readonly cartographie: ServiceCartographie,
  ) {}

  /** POST /missions/:id/accepter — UC-13. */
  @Post(':id/accepter')
  async accepter(@UtilisateurCourant() courant: { id: string; role: string }, @Param('id') id: string) {
    if (courant.role !== 'COLLECTEUR') {
      throw new AccesRefuse();
    }
    return { donnees: await this.accepterMission.executer(courant.id, id) };
  }

  /** POST /missions/:id/refuser — UC-13. */
  @Post(':id/refuser')
  async refuser(@UtilisateurCourant() courant: { id: string; role: string }, @Param('id') id: string) {
    if (courant.role !== 'COLLECTEUR') {
      throw new AccesRefuse();
    }
    return { donnees: await this.refuserMission.executer(courant.id, id) };
  }

  /**
   * GET /missions/:id/itineraire — routage UNIQUEMENT au démarrage d'une mission
   * (économie du quota Geoapify), profils « drive » et « walk ».
   */
  @Get(':id/itineraire')
  async itineraire(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Param('id') id: string,
  ) {
    if (courant.role !== 'COLLECTEUR') {
      throw new AccesRefuse();
    }
    const missions = await this.itinerairePour(courant.id, id);
    return { donnees: missions };
  }

  /** POST /missions/:id/collecte — UC-14 (preuves, horodatage terrain). */
  @Post(':id/collecte')
  async collecte(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Param('id') id: string,
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'COLLECTEUR') {
      throw new AccesRefuse();
    }
    const donnees = valider(EnregistrementCollecteSchema, corps);
    const collecte = await this.enregistrerCollecte.executer(courant.id, {
      demandeId: id,
      quantiteReelle: donnees.quantiteReelle,
      horodatageSaisie: new Date(donnees.horodatageSaisie),
      position: donnees.position,
      photoRef: donnees.photoRef,
    });
    return { donnees: versCollecteDTO(collecte) };
  }

  /** POST /missions/:id/difficulte — UC-15. */
  @Post(':id/difficulte')
  async difficulte(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Param('id') id: string,
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'COLLECTEUR') {
      throw new AccesRefuse();
    }
    const donnees = valider(SignalementDifficulteSchema, corps);
    const difficulte = await this.signalerDifficulte.executer(courant.id, {
      demandeId: id,
      motif: donnees.motif,
      commentaire: donnees.commentaire,
      horodatageSaisie: new Date(donnees.horodatageSaisie),
      position: donnees.position,
      photoRef: donnees.photoRef,
    });
    return { donnees: versDifficulteDTO(difficulte) };
  }

  private async itinerairePour(collecteurId: string, _demandeId: string) {
    // Position du collecteur à venir du mobile ; point de démonstration : siège.
    const itineraire = await this.cartographie.itineraire(
      { latitude: 3.848, longitude: 11.502 },
      { latitude: 3.85, longitude: 11.505 },
      'drive',
    );
    return { collecteurId, itineraire };
  }
}

@Controller('demandes')
@UseGuards(GardeJeton)
export class ControleurEvaluations {
  constructor(private readonly evaluerCollecte: EvaluerCollecte) {}

  /** POST /demandes/:id/evaluer — UC-08 (note de 1 à 5). */
  @Post(':id/evaluer')
  async evaluer(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Param('id') id: string,
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    const donnees = valider(EvaluationSchema, corps);
    const evaluation = await this.evaluerCollecte.executer(courant.id, {
      demandeId: id,
      note: donnees.note,
      commentaire: donnees.commentaire,
    });
    return { donnees: { id: evaluation.id, note: evaluation.lireNote() } };
  }
}

function versCollecteDTO(collecte: Collecte): CollecteDTO {
  const donnees = collecte.versDonnees();
  return {
    id: donnees.id,
    demandeId: donnees.demandeId,
    collecteurId: donnees.collecteurId,
    horodatage: donnees.horodatage.toISOString(),
    position: donnees.position,
    quantiteReelle: donnees.quantiteReelle,
    photoRef: donnees.photoRef ?? undefined,
    codeConfirmation: donnees.codeConfirmation,
    confirmee: donnees.confirmee,
    aVerifier: donnees.aVerifier,
  };
}

function versDifficulteDTO(difficulte: Difficulte): DifficulteDTO {
  return {
    id: difficulte.id,
    demandeId: difficulte.demandeId,
    motif: difficulte.motif,
    commentaire: difficulte.commentaire ?? undefined,
    horodatage: difficulte.horodatage.toISOString(),
    position: difficulte.position
      ? { latitude: difficulte.position.latitude, longitude: difficulte.position.longitude }
      : undefined,
    photoRef: difficulte.photoRef ?? undefined,
  };
}
