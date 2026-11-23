/**
 * Bus d'événements de domaine.
 * C'est le mécanisme qui relie des modules sans créer de dépendance circulaire :
 * « collecte » publie COLLECTE_CONFIRMEE, « paiement » écoute et crédite les points,
 * sans que l'un connaisse l'autre (exigence d'architecture du dossier de conception).
 */
export interface EvenementDomaine {
  readonly type: string;
  readonly survenuLe: Date;
  readonly donnees: Record<string, unknown>;
}

export type EcouteurEvenement = (evenement: EvenementDomaine) => Promise<void> | void;

export interface BusEvenements {
  publier(evenement: EvenementDomaine): Promise<void>;
  /** Retourne une fonction de désabonnement. */
  abonner(type: string, ecouteur: EcouteurEvenement): () => void;
}

/** Types d'événements publiés par les modules métier. */
export const TypesEvenement = {
  DEMANDE_CREEE: 'DEMANDE_CREEE',
  DEMANDE_DIFFUSABLE: 'DEMANDE_DIFFUSABLE',
  DEMANDE_ANNULEE: 'DEMANDE_ANNULEE',
  DEMANDE_CONFIRMEE: 'DEMANDE_CONFIRMEE',
  PAIEMENT_CONFIRME: 'PAIEMENT_CONFIRME',
  PAIEMENT_ECHOUE: 'PAIEMENT_ECHOUE',
  COLLECTE_ENREGISTREE: 'COLLECTE_ENREGISTREE',
  COLLECTE_CONFIRMEE: 'COLLECTE_CONFIRMEE',
  COLLECTE_A_VERIFIER: 'COLLECTE_A_VERIFIER',
  COLLECTE_ANNULEE_APRES_COUP: 'COLLECTE_ANNULEE_APRES_COUP',
  DIFFICULTE_SIGNALEE: 'DIFFICULTE_SIGNALEE',
  DIFFICULTE_REPETEE: 'DIFFICULTE_REPETEE',
  PASSAGE_PUBLIE: 'PASSAGE_PUBLIE',
  POINTS_CREDITES: 'POINTS_CREDITES',
  POINTS_DEBITES: 'POINTS_DEBITES',
  CONFLIT_DETECTE: 'CONFLIT_DETECTE',
  OPERATION_SENSIBLE: 'OPERATION_SENSIBLE',
} as const;

export type TypeEvenement = (typeof TypesEvenement)[keyof typeof TypesEvenement];

/** Construit un événement de domaine à la date courante. */
export function evenement(
  type: TypeEvenement,
  donnees: Record<string, unknown>,
  survenuLe: Date = new Date(),
): EvenementDomaine {
  return { type, survenuLe, donnees };
}

/**
 * Implémentation en mémoire, synchrone, à usage de production simple et de tests.
 * Un écouteur défaillant n'interrompt jamais les autres : son erreur est journalisée.
 */
export class BusEvenementsEnMemoire implements BusEvenements {
  private ecouteurs = new Map<string, EcouteurEvenement[]>();

  abonner(type: string, ecouteur: EcouteurEvenement): () => void {
    const liste = this.ecouteurs.get(type) ?? [];
    liste.push(ecouteur);
    this.ecouteurs.set(type, liste);
    return () => {
      this.ecouteurs.set(
        type,
        (this.ecouteurs.get(type) ?? []).filter((e) => e !== ecouteur),
      );
    };
  }

  async publier(evenementDomaine: EvenementDomaine): Promise<void> {
    const liste = this.ecouteurs.get(evenementDomaine.type) ?? [];
    for (const ecouteur of liste) {
      try {
        await ecouteur(evenementDomaine);
      } catch (erreur) {
        // Un écouteur défaillant ne doit jamais bloquer les autres.
        console.error(`[bus-evenements] écouteur en erreur sur ${evenementDomaine.type}`, erreur);
      }
    }
  }
}
