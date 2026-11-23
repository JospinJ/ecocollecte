import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { AccesRefuse } from '@ecocollecte/noyau';
import { LotSynchronisationSchema } from '@ecocollecte/contrats';
import { valider } from '../../../commun/valider';
import { GardeJeton, UtilisateurCourant } from '../../../commun/garde';
import type { OperationTerrain, ResultatOperation } from '../application/recevoir-lot';
import { RecevoirLotSynchronisation } from '../application/recevoir-lot';

/**
 * POST /synchronisation — lot d'opérations hors ligne, idempotent.
 * Le corps est validé par le schéma partagé (cle + type + charge utile).
 */
@Controller('synchronisation')
@UseGuards(GardeJeton)
export class ControleurSynchronisation {
  constructor(private readonly recevoirLot: RecevoirLotSynchronisation) {}

  @Post()
  async recevoir(@UtilisateurCourant() courant: { id: string; role: string }, @Body() corps: unknown) {
    if (courant.role !== 'COLLECTEUR') {
      throw new AccesRefuse();
    }
    const donnees = valider(LotSynchronisationSchema, corps);
    const operations = donnees.operations.map(
      (operation): OperationTerrain => ({
        cle: operation.cle,
        type: operation.type,
        horodatageSaisie:
          'horodatageSaisie' in operation ? (operation.horodatageSaisie as string) : new Date().toISOString(),
        disponible: 'disponible' in operation ? (operation.disponible as boolean) : undefined,
        demandeId: 'demandeId' in operation ? (operation.demandeId as string) : undefined,
        quantiteReelle: 'quantiteReelle' in operation ? (operation.quantiteReelle as number) : undefined,
        position: 'position' in operation ? (operation.position as OperationTerrain['position']) : undefined,
        photoRef: 'photoRef' in operation ? (operation.photoRef as string) : undefined,
        codeConfirmation:
          'codeConfirmation' in operation ? (operation.codeConfirmation as string | undefined) : undefined,
        motif: 'motif' in operation ? (operation.motif as OperationTerrain['motif']) : undefined,
        commentaire: 'commentaire' in operation ? (operation.commentaire as string) : undefined,
      }),
    );
    const resultats: ResultatOperation[] = await this.recevoirLot.executer(courant.id, operations);
    return { donnees: { resultats } };
  }
}
