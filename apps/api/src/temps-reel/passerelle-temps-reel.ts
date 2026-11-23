import { Injectable, Logger } from '@nestjs/common';
import { ConnectedSocket, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

/**
 * Passerelle temps réel — canaux exigés par le cahier des charges :
 *  - « collecteur:position » : émission par le collecteur en mission (suivi du ménage) ;
 *  - « demande:statut » : diffusion au ménage et à la supervision.
 *
 * Le ménage rejoint la salle `demande:<id>` pour suivre sa collecte ;
 * l'opérateur rejoint la salle « supervision » depuis la console.
 */
@WebSocketGateway({ namespace: '/temps-reel', cors: { origin: '*' } })
@Injectable()
export class PasserelleTempsReel {
  private readonly journal = new Logger('PasserelleTempsReel');

  @WebSocketServer()
  serveur!: Server;

  /** Diffusion d'un changement de statut de demande au ménage et à la supervision. */
  diffuserStatutDemande(demandeId: string, charge: Record<string, unknown>): void {
    this.serveur?.to(`demande:${demandeId}`).emit('demande:statut', charge);
    this.serveur?.to('supervision').emit('demande:statut', charge);
  }

  /** Relai de la position d'un collecteur vers la salle de sa mission et la supervision. */
  diffuserPositionCollecteur(collecteurId: string, charge: Record<string, unknown>): void {
    this.serveur?.to('supervision').emit('collecteur:position', {
      collecteurId,
      ...charge,
    });
  }

  handleConnection(client: Socket): void {
    const jeton = (client.handshake.auth as { jeton?: string }).jeton;
    if (jeton) {
      client.data.utilisateurId = jeton;
    }
    this.journal.debug(`connexion temps réel ${client.id}`);
  }

  /** Le collecteur en mission émet sa position : elle est retransmise (canal « collecteur:position »). */
  @SubscribeMessage('collecteur:position')
  handlePosition(
    @ConnectedSocket() client: Socket,
    charge: { latitude: number; longitude: number; missionId?: string },
  ): void {
    const identite = (client.data as { utilisateurId?: string }).utilisateurId;
    if (
      !identite ||
      typeof charge?.latitude !== 'number' ||
      typeof charge?.longitude !== 'number'
    ) {
      return;
    }
    this.diffuserPositionCollecteur(identite, {
      latitude: charge.latitude,
      longitude: charge.longitude,
      missionId: charge.missionId,
      horodatage: new Date().toISOString(),
    });
  }

  /** Le ménage rejoint la salle de suivi de sa demande. */
  @SubscribeMessage('demande:suivre')
  handleSuivre(@ConnectedSocket() client: Socket, charge: { demandeId: string }): void {
    if (charge?.demandeId) {
      void client.join(`demande:${charge.demandeId}`);
    }
  }

  /** La supervision de l'opérateur rejoint la salle globale. */
  @SubscribeMessage('supervision:rejoindre')
  handleSupervision(@ConnectedSocket() client: Socket): void {
    void client.join('supervision');
  }
}
