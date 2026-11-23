import { Inject, Injectable } from '@nestjs/common';
import { PRISMA } from '../../../commun/prisma.module';
import type {
  CanalNotification,
  DepotNotifications,
  DestinataireNotification,
  HeuresAutorisees,
  MessageNotification,
} from '../domaine/ports';

/* ---------------------------------------------------------------------------
 * Canaux de notification et journal — adaptateurs de la transversale.
 * Aucune passerelle SMS n'est disponible (section 5.1) : le canal SMS est
 * SIMULÉ — écrit dans les journaux, visible dans la console d'administration.
 * Le canal poussée Firebase est décrit mais non activé (notifications locales
 * Expo suffisent à démontrer rappels et arrivée du collecteur).
 * ------------------------------------------------------------------------- */

interface LigneNotification {
  id: string;
  destinataire: string;
  canal: string;
  message: string;
  emisLe: Date;
}

interface DepotBrutNotifications {
  create(args: { data: Omit<LigneNotification, 'id'> & { id: string } }): Promise<LigneNotification>;
  findMany(args?: { orderBy?: string; take?: number }): Promise<LigneNotification[]>;
}

@Injectable()
export class DepotNotificationsPrisma implements DepotNotifications {
  constructor(@Inject(PRISMA) private readonly prisma: { notification: DepotBrutNotifications }) {}

  async enregistrer(entree: {
    destinataire: string;
    canal: string;
    message: string;
    emisLe: Date;
  }) {
    await this.prisma.notification.create({
      data: {
        id: `not_${entree.emisLe.getTime()}_${Math.floor(Math.random() * 1e6)}`,
        destinataire: entree.destinataire,
        canal: entree.canal,
        message: entree.message,
        emisLe: entree.emisLe,
      },
    });
  }

  async listerRecentes(limite = 50) {
    const lignes = await this.prisma.notification.findMany({ take: limite });
    return lignes
      .sort((a, b) => b.emisLe.getTime() - a.emisLe.getTime())
      .map((ligne) => ({
        destinataire: ligne.destinataire,
        canal: ligne.canal,
        message: ligne.message,
        emisLe: ligne.emisLe,
      }));
  }
}

/** Canal SMS simulé — trace tout ce qu'un opérateur réel recevrait. */
export class CanalSmsSimule {
  readonly canal: CanalNotification = 'SMS';

  async emettre(destinataire: DestinataireNotification, message: MessageNotification): Promise<void> {
    console.info(`[notification:sms] à ${destinataire.telephone} — ${message.titre} : ${message.corps}`);
  }
}

/**
 * Canal poussée décrit, non activé (section 5.1) : l'adaptateur Firebase
 * Cloud Messaging est documenté ; les notifications locales Expo démontrent
 * déjà les rappels et l'arrivée du collecteur sur mobile.
 */
export class CanalPousseDecrit {
  readonly canal: CanalNotification = 'PUSH';

  async emettre(destinataire: DestinataireNotification, message: MessageNotification): Promise<void> {
    console.info(
      `[notification:push] à ${destinataire.id} — ${message.titre} (adaptateur FCM décrit, inactif : notification locale Expo côté mobile)`,
    );
  }
}

/** Heures autorisées : défauts du noyau, surcharge « heuresNotifications » en base. */
@Injectable()
export class HeuresAutoriseesPrisma implements HeuresAutorisees {
  constructor(@Inject(PRISMA) private readonly prisma: { parametre: { findUnique(args: { where: { cle: string } }): Promise<{ cle: string; valeur: unknown } | null> } }) {}

  private cache: { debut: number; fin: number } | null = null;

  async heureDebut(): Promise<number> {
    await this.charger();
    return this.cache?.debut ?? 6;
  }

  async heureFin(): Promise<number> {
    await this.charger();
    return this.cache?.fin ?? 22;
  }

  private async charger(): Promise<void> {
    if (this.cache) {
      return;
    }
    const ligne = await this.prisma.parametre.findUnique({
      where: { cle: 'heuresNotifications' },
    });
    const valeur = (ligne?.valeur ?? {}) as { debut?: number; fin?: number };
    this.cache = { debut: valeur.debut ?? 6, fin: valeur.fin ?? 22 };
  }
}
