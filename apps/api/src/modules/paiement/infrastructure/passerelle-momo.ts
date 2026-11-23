import type { Montant, Reference, Telephone } from '@ecocollecte/noyau';
import type { PasserelleRemboursable, Transaction } from '../domaine/ports';

/**
 * SQUELETTE — Passerelle MTN MoMo.
 *
 * Non branchée et exclue des tests d'intégration : aucun contrat n'est signé
 * avec l'opérateur (section 5.1 du cahier des charges). Les signatures et le
 * format des requêtes sont documentés ci-dessous pour que le branchement
 * ultérieur soit une simple écriture d'implémentation, sans retouches ailleurs.
 *
 * Mise en service prévue :
 *  1. renseigner MTN_MOMO_CLE_ABONNEMENT et MTN_MOMO_CLE_API dans l'environnement ;
 *  2. implémenter initier/statut/rembourser selon les formats ci-dessous ;
 *  3. régler PASSERELLE_PAIEMENT=momo.
 *
 * Formats attendus (documents publics « MTN MoMo API », produit « collections ») :
 *  - initier : POST https://sandbox.mtn.com/collection/v1_0/requesttopay
 *    { amount: string, currency: 'XAF', externalId, payer: { partyIdType: 'MSISDN', partyId } }
 *    header : X-Reference-Id (uuid), X-Target-Environment, Ocp-Apim-Subscription-Key, Authorization: Bearer
 *  - statut : GET /collection/v1_0/requesttopay/{X-Reference-Id}
 *    réponse : { status: 'PENDING' | 'SUCCESSFUL' | 'FAILED', reason }
 *  - rembourser : POST /collection/v1_0/refund { amount, currency, externalId,
 *    payerMessage, payeeMessage, referenceToBeRefunded }
 *  - webhook attendu par l'API EcoCollecte : POST /api/v1/paiements/rappel
 *    { reference, statut: 'CONFIRME'|'ECHOUE'|'REMBOURSE', horodatage, details }
 */
export class PasserelleMomo implements PasserelleRemboursable {
  constructor(
    private readonly environnement: { cleAbonnement: string; cleApi: string; cible: string } = {
      cleAbonnement: process.env.MTN_MOMO_CLE_ABONNEMENT ?? '',
      cleApi: process.env.MTN_MOMO_CLE_API ?? '',
      cible: process.env.MTN_MOMO_ENVIRONNEMENT ?? 'sandbox',
    },
  ) {}

  moyen(): 'MOMO' {
    return 'MOMO';
  }

  async initier(_montant: Montant, _telephone: Telephone): Promise<Transaction> {
    throw new Error(
      'PasserelleMomo est un squelette documenté, volontairement non branchée (aucun contrat opérateur). ' +
        'Voir la documentation de classe : implémenter requesttopay puis régler PASSERELLE_PAIEMENT=momo.',
    );
  }

  async statut(_reference: Reference): Promise<Transaction['statut']> {
    throw new Error('PasserelleMomo : squelette non branché (voir la documentation de classe).');
  }

  async rembourser(_reference: Reference): Promise<{ referenceAvoir: string }> {
    throw new Error('PasserelleMomo : squelette non branché (voir la documentation de classe).');
  }
}
