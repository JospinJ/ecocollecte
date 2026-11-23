import type { Horloge } from '@ecocollecte/noyau';
import type {
  CanalNotification,
  DepotNotifications,
  DestinataireNotification,
  HeuresAutorisees,
  MessageNotification,
  ResultatEnvoi,
  ServiceNotification,
} from '../domaine/ports';

/* ---------------------------------------------------------------------------
 * Application de la transversale notification : composition du message,
 * choix du canal selon la préférence, respect de la fenêtre horaire (règle 14).
 * Les canaux (SMS simulé, poussée décrite) vivent dans l'infrastructure.
 * ------------------------------------------------------------------------- */

interface CanalSortie {
  readonly canal: CanalNotification;
  emettre(destinataire: DestinataireNotification, message: MessageNotification): Promise<void>;
}

/**
 * Service de notification : envoie sur le canal préféré dans la fenêtre
 * autorisée ; hors fenêtre, un message non urgent est DIFFÉRÉ (jamais perdu),
 * un message urgent passe immédiatement (règle n° 14 : « sauf urgence »).
 */
export class ServiceNotificationMetier implements ServiceNotification {
  private fileDifferee: Array<{ destinataire: DestinataireNotification; message: MessageNotification }> = [];

  constructor(
    private readonly canaux: CanalSortie[],
    private readonly depot: DepotNotifications,
    private readonly horloge: Horloge,
    private readonly heures: HeuresAutorisees,
  ) {}

  async envoyer(
    destinataire: DestinataireNotification,
    message: MessageNotification,
  ): Promise<ResultatEnvoi> {
    if (destinataire.canalPrefere === 'AUCUNE') {
      return { emis: false, canal: 'AUCUNE' };
    }
    const dansLaFenetre = await this.estDansLaFenetre();
    if (!dansLaFenetre && !message.urgent) {
      // Différé au prochain créneau autorisé — la règle ne dit pas « perdu ».
      this.fileDifferee.push({ destinataire, message });
      return { emis: false, canal: 'DIFFERE', differeLe: this.prochaineOuverture() };
    }
    const canal = this.canal(destinataire.canalPrefere);
    await canal.emettre(destinataire, message);
    await this.depot.enregistrer({
      destinataire: destinataire.telephone,
      canal: destinataire.canalPrefere,
      message: `${message.titre} — ${message.corps}`,
      emisLe: this.horloge.maintenant(),
    });
    return { emis: true, canal: destinataire.canalPrefere };
  }

  async rejouerDifferees(): Promise<number> {
    if (this.fileDifferee.length === 0) {
      return 0;
    }
    if (!(await this.estDansLaFenetre())) {
      return 0;
    }
    const aEnvoyer = this.fileDifferee;
    this.fileDifferee = [];
    for (const attente of aEnvoyer) {
      const canal = this.canal(attente.destinataire.canalPrefere);
      await canal.emettre(attente.destinataire, attente.message);
      await this.depot.enregistrer({
        destinataire: attente.destinataire.telephone,
        canal: attente.destinataire.canalPrefere,
        message: `${attente.message.titre} — ${attente.message.corps}`,
        emisLe: this.horloge.maintenant(),
      });
    }
    return aEnvoyer.length;
  }

  private canal(canal: CanalNotification): CanalSortie {
    const trouve = this.canaux.find((c) => c.canal === canal);
    if (!trouve) {
      throw new Error(`canal de notification inconnu : ${canal}`);
    }
    return trouve;
  }

  private async estDansLaFenetre(): Promise<boolean> {
    const heure = this.horloge.maintenant().getHours();
    return heure >= (await this.heures.heureDebut()) && heure < (await this.heures.heureFin());
  }

  private prochaineOuverture(): Date {
    const ouverture = this.horloge.maintenant();
    ouverture.setHours(6, 0, 0, 0);
    ouverture.setDate(ouverture.getDate() + 1);
    return ouverture;
  }
}
