import type { Montant, Reference, Telephone } from '@ecocollecte/noyau';
import type { PasserellePaiement } from '../domaine/ports';

/**
 * Paiement en espèces : le règlement est constaté par le collecteur au moment
 * de la collecte. Cette passerelle n'offre PAS la capacité de remboursement :
 * un remboursement espèces passe par un avoir manuel tracé par l'opérateur —
 * la capacité optionnelle reste isolée dans PasserelleRemboursable (Liskov).
 */
export class PaiementEspeces implements PasserellePaiement {
  private especesEncaisses = new Map<string, Date>();

  moyen(): 'ESPECES' {
    return 'ESPECES';
  }

  async initier(_montant: Montant, _telephone: Telephone) {
    const reference = `ESP-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    this.especesEncaisses.set(reference, new Date());
    // Les espèces sont encaissées à la prestation : la transaction est
    // immédiatement constatée (CONFIRME), aucun rappel d'opérateur n'existe.
    return { reference, statut: 'CONFIRME' as const };
  }

  async statut(reference: Reference) {
    if (!this.especesEncaisses.has(reference.valeur)) {
      throw new Error(`référence espèces inconnue : ${reference.valeur}`);
    }
    return 'CONFIRME' as const;
  }
}
