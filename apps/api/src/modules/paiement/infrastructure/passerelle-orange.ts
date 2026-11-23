import type { Montant, Reference, Telephone } from '@ecocollecte/noyau';
import type { PasserelleRemboursable, Transaction } from '../domaine/ports';

/**
 * SQUELETTE — Passerelle Orange Money Cameroun.
 *
 * Non branchée et exclue des tests d'intégration (section 5.1 du cahier des
 * charges). Signatures et formats documentés pour le branchement ultérieur.
 *
 * Mise en service prévue :
 *  1. renseigner ORANGE_MONEY_CLIENT_ID, ORANGE_MONEY_CLIENT_SECRET,
 *     ORANGE_MONEY_MARCHAND_ID dans l'environnement ;
 *  2. implémenter initier/statut/rembourser selon les formats ci-dessous ;
 *  3. régler PASSERELLE_PAIEMENT=orange.
 *
 * Formats attendus (documents publics « Orange Money Web Payment API ») :
 *  - authentification : POST /oauth/v3/token {grant_type: client_credentials}
 *  - initier : POST /orange-money-webpay/dev/v1/webpayment
 *    { merchant_key, currency: 'XAF', order_id, amount, return_url, cancel_url,
 *      notif_url, lang, reference }
 *  - statut : POST /orange-money-webpay/dev/v1/transactionstatus { order_id, amount }
 *  - remboursement : à convenir contractuellement (non couvert par l'API publique).
 *  - webhook attendu par l'API EcoCollecte : POST /api/v1/paiements/rappel
 *    { reference, statut: 'CONFIRME'|'ECHOUE'|'REMBOURSE', horodatage, details }
 */
export class PasserelleOrangeMoney implements PasserelleRemboursable {
  constructor(
    private readonly environnement: {
      identifiantClient: string;
      secretClient: string;
      marchandId: string;
    } = {
      identifiantClient: process.env.ORANGE_MONEY_CLIENT_ID ?? '',
      secretClient: process.env.ORANGE_MONEY_CLIENT_SECRET ?? '',
      marchandId: process.env.ORANGE_MONEY_MARCHAND_ID ?? '',
    },
  ) {}

  moyen(): 'ORANGE_MONEY' {
    return 'ORANGE_MONEY';
  }

  async initier(_montant: Montant, _telephone: Telephone): Promise<Transaction> {
    throw new Error(
      'PasserelleOrangeMoney est un squelette documenté, volontairement non branchée (aucun contrat opérateur). ' +
        'Voir la documentation de classe : implémenter webpayment puis régler PASSERELLE_PAIEMENT=orange.',
    );
  }

  async statut(_reference: Reference): Promise<Transaction['statut']> {
    throw new Error('PasserelleOrangeMoney : squelette non branché (voir la documentation de classe).');
  }

  async rembourser(_reference: Reference): Promise<{ referenceAvoir: string }> {
    throw new Error('PasserelleOrangeMoney : squelette non branché (voir la documentation de classe).');
  }
}
