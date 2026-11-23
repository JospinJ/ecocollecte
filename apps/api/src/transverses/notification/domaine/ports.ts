/**
 * Transversale Notification (T-NOT) — règle n° 14 :
 * aucune notification entre 22 h et 6 h, sauf urgence.
 * Cinq modules sur six notifient : centraliser évite six implémentations divergentes.
 */

export const SERVICE_NOTIFICATION = Symbol('SERVICE_NOTIFICATION');
export const DEPOT_NOTIFICATIONS = Symbol('DEPOT_NOTIFICATIONS');
export const HEURES_AUTORISEES = Symbol('HEURES_AUTORISEES');

export type CanalNotification = 'PUSH' | 'SMS' | 'AUCUNE';

export interface DestinataireNotification {
  id: string;
  telephone: string;
  canalPrefere: CanalNotification;
}

export interface MessageNotification {
  titre: string;
  corps: string;
  urgent?: boolean;
}

export interface ResultatEnvoi {
  emis: boolean;
  canal: CanalNotification | 'DIFFERE';
  differeLe?: Date;
}

/** Service de notification : compose, choisit le canal et respecte les heures autorisées. */
export interface ServiceNotification {
  envoyer(destinataire: DestinataireNotification, message: MessageNotification): Promise<ResultatEnvoi>;
  /** File des notifications de nuit, envoyées dès l'ouverture de la fenêtre (6 h). */
  rejouerDifferees(): Promise<number>;
}

/** Journal des notifications émises — visible dans la console d'administration. */
export interface DepotNotifications {
  enregistrer(entree: {
    destinataire: string;
    canal: string;
    message: string;
    emisLe: Date;
  }): Promise<void>;
  listerRecentes(limite?: number): Promise<
    Array<{ destinataire: string; canal: string; message: string; emisLe: Date }>
  >;
}

/** Fenêtre horaire autorisée (surchargeable par l'administrateur). */
export interface HeuresAutorisees {
  heureDebut(): Promise<number>;
  heureFin(): Promise<number>;
}
