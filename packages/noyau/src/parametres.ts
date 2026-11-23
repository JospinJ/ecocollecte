/**
 * Paramètres par défaut des règles de gestion.
 * Centralisés dans le noyau, surchargeables en base (table « parametres ») par
 * l'administrateur (cas d'utilisation UC-22). Chaque règle du cahier des charges
 * s'appuie sur la valeur correspondante.
 */
export const PARAMETRES_DEFAUT = {
  /** Nombre maximal de demandes ponctuelles simultanées en attente (règle n° 2). */
  MAX_DEMANDES_SIMULTANEES: 2,
  /** Délai minimal entre l'heure courante et le créneau demandé (règle n° 3). */
  DELAI_MINIMUM_CRENEAU_HEURES: 2,
  /** Durée minimale d'un créneau. */
  DUREE_MINIMALE_CRENEAU_MINUTES: 30,
  /** Écart position collecteur / domicile au-delà duquel la collecte est « à vérifier » (règle n° 6). */
  RAYON_VERIFICATION_COLLECTE_METRES: 100,
  /** Délai sans contestation après lequel la collecte est réputée confirmée (règle n° 8). */
  DELAI_CONFIRMATION_AUTOMATIQUE_HEURES: 24,
  /** Délai d'irréversibilité d'une confirmation (règle n° 7). */
  DELAI_IRREVERSIBILITE_HEURES: 48,
  /** Nombre de difficultés « domicile inaccessible » déclenchant la proposition d'un point de remise (règle n° 15). */
  SEUIL_DIFFICULTES_REPETEES: 3,
  /** Fenêtre horaire des notifications (règle n° 14 : aucune notification entre 22 h et 6 h, sauf urgence). */
  HEURE_DEBUT_NOTIFICATIONS: 6,
  HEURE_FIN_NOTIFICATIONS: 22,
  /** Barème des points de récompense. */
  POINTS_PAR_COLLECTE: 10,
  POINTS_PAR_EVALUATION: 5,
  /** Délai de confirmation de la passerelle de paiement simulée (section 5.1 du cahier des charges). */
  DELAI_CONFIRMATION_SIMULATION_MS: 3000,
} as const;

export type Parametres = typeof PARAMETRES_DEFAUT;
