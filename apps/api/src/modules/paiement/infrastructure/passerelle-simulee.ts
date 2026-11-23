import type { Horloge, Montant, Reference, Telephone } from '@ecocollecte/noyau';
import { MontantInvalide } from '@ecocollecte/noyau';
import type { PasserelleRemboursable, ScenarioSimulation } from '../domaine/ports';
import type { ConfigurationSimulation } from '../domaine/ports';

/** Charge d'un rappel d'opérateur — exactement le format d'un webhook réel. */
export interface ChargeRappel {
  reference: string;
  statut: 'CONFIRME' | 'ECHOUE' | 'REMBOURSE';
  horodatage: string;
  details?: Record<string, unknown>;
}

/**
 * Passerelle de paiement SIMULÉE (section 5.1 du cahier des charges) —
 * ce n'est pas un bouchon paresseux : elle démontre tout le parcours et
 * éprouve la robustesse du domaine.
 *
 *  - initier() renvoie une référence et passe au statut EN_COURS, puis CONFIRME
 *    après un délai configurable (DELAIS_CONFIRMATION_SIMULATION_MS, 3 s par défaut) ;
 *  - le panneau de simulation peut imposer, pour la prochaine transaction :
 *    succès, échec pour solde insuffisant, délai d'attente sans réponse,
 *    ou double débit ;
 *  - un taux d'échec aléatoire (SIMULATION_TAUX_ECHEC) éprouve les scénarios
 *    exceptionnels ;
 *  - elle émet un rappel (webhook) vers l'API, exactement comme le ferait un
 *    opérateur réel : le code de réconciliation est réellement exercé ;
 *  - elle respecte le même jeu de tests de contrat qu'une passerelle réelle.
 *
 * Le jour où les accès MTN MoMo ou Orange Money seront obtenus, le passage en
 * production consistera à écrire la classe correspondante et à changer la
 * variable PASSERELLE_PAIEMENT=simulee|momo|orange. Aucune autre ligne ne change.
 */
export class PasserelleSimulee implements PasserelleRemboursable {
  private transactions = new Map<string, { statut: string; horodatage: Date }>();

  constructor(
    private readonly options: {
      moyen: 'MOMO' | 'ORANGE_MONEY';
      configuration: ConfigurationSimulation;
      delaiMs?: number;
      tauxEchecBase?: number;
      emettreRappel?: (charge: ChargeRappel) => Promise<void>;
      urlRappel?: string | null;
      horloge?: Horloge;
    },
  ) {}

  moyen(): 'MOMO' | 'ORANGE_MONEY' {
    return this.options.moyen;
  }

  async initier(montant: Montant, _telephone: Telephone) {
    if (montant.valeur <= 0) {
      throw new MontantInvalide(montant.valeur);
    }
    const reference = `SIM-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    const maintenant = this.horloge().maintenant();
    this.transactions.set(reference, { statut: 'EN_COURS', horodatage: maintenant });

    const scenario = await this.options.configuration.consommerScenarioImpose();
    const tauxEchec =
      (await this.options.configuration.lireTauxEchec()) ?? this.options.tauxEchecBase ?? 0;
    const echecAleatoire = tauxEchec > 0 && Math.random() < tauxEchec;

    if (scenario === 'DELAI_ATTENTE') {
      // Opérateur muet : aucun rappel n'est émis ; le statut reste EN_COURS
      // et c'est la relance de réconciliation qui devra trancher.
      return { reference, statut: 'EN_COURS' as const };
    }

    const emissions: Array<ChargeRappel> = [];
    if (scenario === 'SOLDE_INSUFFISANT' || echecAleatoire) {
      emissions.push({
        reference,
        statut: 'ECHOUE',
        horodatage: maintenant.toISOString(),
        details: { raison: scenario === 'SOLDE_INSUFFISANT' ? 'solde insuffisant' : 'échec aléatoire simulé' },
      });
    } else if (scenario === 'DOUBLE_DEBIT') {
      // Deux rappels CONFIRME pour la même référence : la réconciliation
      // idempotente doit ignorer le second sans recréer quoi que ce soit.
      emissions.push({ reference, statut: 'CONFIRME', horodatage: maintenant.toISOString() });
      emissions.push({ reference, statut: 'CONFIRME', horodatage: maintenant.toISOString() });
    } else {
      emissions.push({ reference, statut: 'CONFIRME', horodatage: maintenant.toISOString() });
    }

    // En mode immédiat l'émission est attendue ; en mode différé, seul le
    // minuteur est planifié (initier reste rapide).
    await this.programmer(maintenant, emissions, reference);
    return { reference, statut: 'EN_COURS' as const };
  }

  async statut(reference: Reference) {
    const transaction = this.transactions.get(reference.valeur);
    if (!transaction) {
      throw new Error(`réference inconnue de la passerelle simulée : ${reference.valeur}`);
    }
    return transaction.statut as 'INITIE' | 'EN_COURS' | 'CONFIRME' | 'ECHOUE' | 'REMBOURSE';
  }

  async rembourser(reference: Reference) {
    if (!this.transactions.has(reference.valeur)) {
      throw new Error(`référence inconnue de la passerelle simulée : ${reference.valeur}`);
    }
    this.transactions.set(reference.valeur, { statut: 'REMBOURSE', horodatage: new Date() });
    await this.emettre({
      reference: reference.valeur,
      statut: 'REMBOURSE',
      horodatage: new Date().toISOString(),
    });
    return { referenceAvoir: `AVO-${reference.valeur}` };
  }

  /** Scénario imposé par le panneau de l'administrateur. */
  async forcerScenario(scenario: ScenarioSimulation | null): Promise<void> {
    await this.options.configuration.imposerScenario(scenario);
  }

  private horloge(): Horloge {
    return this.options.horloge ?? { maintenant: () => new Date() };
  }

  private async programmer(
    emisLe: Date,
    emissions: ChargeRappel[],
    reference: string,
  ): Promise<void> {
    const delaiMs = this.options.delaiMs ?? 3000;
    if (delaiMs <= 0) {
      // Mode immédiat (tests et console de démonstration) : émission attendue.
      await this.rejouer(emisLe, emissions, reference);
      return;
    }
    setTimeout(() => {
      void this.rejouer(emisLe, emissions, reference);
    }, delaiMs);
  }

  private async rejouer(_emisLe: Date, emissions: ChargeRappel[], reference: string): Promise<void> {
    const derniere = emissions[emissions.length - 1];
    if (this.transactions.has(reference)) {
      this.transactions.set(reference, {
        statut: derniere.statut,
        horodatage: new Date(),
      });
    }
    for (const charge of emissions) {
      await this.emettre(charge);
    }
  }

  private async emettre(charge: ChargeRappel): Promise<void> {
    const emetteur = this.options.emettreRappel ?? this.emissionParDefaut.bind(this);
    await emetteur(charge);
  }

  /** Émission réelle vers l'API (webhook), comme un opérateur en production. */
  private async emissionParDefaut(charge: ChargeRappel): Promise<void> {
    const url = this.options.urlRappel ?? `${process.env.API_URL ?? 'http://localhost:3000/api/v1'}/paiements/rappel`;
    try {
      const reponse = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(charge),
      });
      if (!reponse.ok) {
        console.warn(`[passerelle-simulee] rappel ${charge.statut} non accepté (${reponse.status})`);
      }
    } catch (erreur) {
      console.warn('[passerelle-simulee] rappel non joignable, sera relevé par la relance', erreur);
    }
  }
}
