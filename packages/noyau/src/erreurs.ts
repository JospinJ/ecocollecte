/**
 * Erreurs métier du noyau EcoCollecte.
 * Chaque erreur porte un code métier exploitable par l'API ({ code, message, details })
 * et ne mentionne jamais une technologie ni un fournisseur.
 */
export class ErreurMetier extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** Le quartier n'est pas ouvert au service (règle de gestion n° 1). */
export class QuartierNonDesservi extends ErreurMetier {
  constructor(position?: { latitude: number; longitude: number }) {
    super(
      'QUARTIER_NON_DESSERVI',
      "Le quartier n'est pas ouvert au service EcoCollecte. Votre demande a été enregistrée dans les zones demandées.",
      position ? { position } : undefined,
    );
  }
}

/** Créneau invalide : passé, trop court ou incohérent (règles n° 3 et durée minimale). */
export class CreneauInvalide extends ErreurMetier {
  constructor(raison: string, details?: Record<string, unknown>) {
    super('CRENEAU_INVALIDE', `Créneau invalide : ${raison}`, details);
  }
}

/** Le ménage dépasse le nombre de demandes ponctuelles simultanées en attente (règle n° 2). */
export class TropDeDemandesEnAttente extends ErreurMetier {
  constructor(maximum: number) {
    super(
      'TROP_DE_DEMANDES_EN_ATTENTE',
      `Vous avez déjà ${maximum} demandes ponctuelles en attente. Attendez leur traitement ou passez par un abonnement.`,
      { maximum },
    );
  }
}

/** Impayé bloquant la création d'une nouvelle demande. */
export class ImpayeBloquant extends ErreurMetier {
  constructor(montantDu: number) {
    super(
      'IMPAYE_BLOQUANT',
      'Un paiement précédent est resté impayé et bloque toute nouvelle demande.',
      { montantDu },
    );
  }
}

/** Moyen de paiement demandé indisponible. */
export class MoyenPaiementIndisponible extends ErreurMetier {
  constructor(moyen: string) {
    super('MOYEN_PAIEMENT_INDISPONIBLE', `Le moyen de paiement « ${moyen} » n'est pas disponible.`, {
      moyen,
    });
  }
}

/** Montant invalide : non entier ou négatif. */
export class MontantInvalide extends ErreurMetier {
  constructor(valeur: unknown) {
    super('MONTANT_INVALIDE', 'Le montant doit être un nombre entier de francs CFA, positif ou nul.', {
      valeur: String(valeur),
    });
  }
}

/** Téléphone invalide (format camerounais attendu : 6XXXXXXXX). */
export class TelephoneInvalide extends ErreurMetier {
  constructor(valeur: unknown) {
    super('TELEPHONE_INVALIDE', 'Numéro de téléphone camerounais invalide (format attendu : 6XXXXXXXX).', {
      valeur: String(valeur),
    });
  }
}

/** Coordonnées hors des plages valides. */
export class PositionInvalide extends ErreurMetier {
  constructor(raison: string) {
    super('POSITION_INVALIDE', `Position invalide : ${raison}`);
  }
}

/** Précision GPS supérieure au seuil admis sans confirmation explicite du ménage. */
export class PrecisionInsuffisante extends ErreurMetier {
  constructor(precision: number) {
    super(
      'PRECISION_INSUFFISANTE',
      `La précision GPS (${precision} m) dépasse le seuil admis. Confirmez la position manuellement.`,
      { precision },
    );
  }
}

/** Solde de points insuffisant pour obtenir la récompense. */
export class SoldePointsInsuffisant extends ErreurMetier {
  constructor(requis: number, disponible: number) {
    super(
      'SOLDE_POINTS_INSUFFISANT',
      `Solde de points insuffisant : ${requis} points requis, ${disponible} disponibles.`,
      { requis, disponible },
    );
  }
}

/** Récompense momentanément épuisée ou inconnue. */
export class RecompenseIndisponible extends ErreurMetier {
  constructor(code: string) {
    super('RECOMPENSE_INDISPONIBLE', 'Récompense indisponible ou inconnue.', { code });
  }
}

/** La demande a déjà été affectée à un collecteur. */
export class DemandeDejaAffectee extends ErreurMetier {
  constructor(idDemande: string) {
    super('DEMANDE_DEJA_AFFECTEE', 'La demande a déjà été affectée à un collecteur.', {
      idDemande,
    });
  }
}

/** La demande n'est plus annulable (mission en cours ou déjà honorée). */
export class DemandeNonAnnulable extends ErreurMetier {
  constructor(statut: string) {
    super('DEMANDE_NON_ANNULABLE', 'La demande ne peut plus être annulée dans son état actuel.', {
      statut,
    });
  }
}

/** Tentative de modification au-delà du délai d'irréversibilité (règle n° 7). */
export class ConfirmationTardive extends ErreurMetier {
  constructor(horodatage: Date) {
    super(
      'CONFIRMATION_TARDIVE',
      'Le délai de modification est dépassé : la collecte est confirmée depuis plus de 48 heures.',
      { horodatage: horodatage.toISOString() },
    );
  }
}

/** Code de confirmation erroné. */
export class CodeConfirmationInvalide extends ErreurMetier {
  constructor() {
    super('CODE_CONFIRMATION_INVALIDE', 'Code de confirmation erroné.');
  }
}

/** Mission introuvable ou plus proposée au collecteur. */
export class MissionNonDisponible extends ErreurMetier {
  constructor(idDemande: string) {
    super('MISSION_NON_DISPONIBLE', 'Mission introuvable ou déjà attribuée.', { idDemande });
  }
}

/** Identifiants de connexion invalides. */
export class IdentifiantsInvalides extends ErreurMetier {
  constructor() {
    super('IDENTIFIANTS_INVALIDES', 'Téléphone ou mot de passe incorrect.');
  }
}

/** Compte inactif ou non encore validé. */
export class CompteInactif extends ErreurMetier {
  constructor(statut: string) {
    super('COMPTE_INACTIF', 'Compte inactif ou en attente de validation.', { statut });
  }
}

/** Code OTP erroné ou expiré. */
export class OtpInvalide extends ErreurMetier {
  constructor() {
    super('OTP_INVALIDE', 'Code de vérification erroné ou expiré.');
  }
}

/** Tarif introuvable pour le couple quartier / type de service. */
export class TarifIntrouvable extends ErreurMetier {
  constructor(quartier: string, type: string) {
    super('TARIF_INTROUVABLE', 'Aucun tarif défini pour ce quartier et ce type de service.', {
      quartier,
      type,
    });
  }
}

/** Abonnement inconnu, expiré ou suspendu. */
export class AbonnementInvalide extends ErreurMetier {
  constructor(raison: string) {
    super('ABONNEMENT_INVALIDE', `Abonnement invalide : ${raison}`);
  }
}

/** Entité introuvable, erreur générique portée par le code NOT_FOUND. */
export class Introuvable extends ErreurMetier {
  constructor(quoi: string) {
    super('INTROUVABLE', `${quoi} introuvable.`);
  }
}

/** Accès non autorisé pour le rôle courant. */
export class AccesRefuse extends ErreurMetier {
  constructor() {
    super('ACCES_REFUSE', "Vous n'êtes pas autorisé à effectuer cette opération.");
  }
}

/** Référence externe invalide (vide ou trop longue). */
export class ReferenceInvalide extends ErreurMetier {
  constructor(valeur: unknown) {
    super('REFERENCE_INVALIDE', 'Référence externe invalide.', { valeur: String(valeur) });
  }
}
