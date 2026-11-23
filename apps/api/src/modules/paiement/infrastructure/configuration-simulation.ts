/**
 * Panneau de simulation — état en mémoire, piloté par la console
 * d'administration (POST /admin/integrations/simulation).
 * Remise à zéro au redémarrage : voulu, le panneau prépare la PROCHAINE
 * transaction, il n'est pas une configuration persistante.
 */
export class ConfigurationSimulationMemoire {
  private scenario: 'SUCCES' | 'SOLDE_INSUFFISANT' | 'DELAI_ATTENTE' | 'DOUBLE_DEBIT' | null = null;
  private tauxEchec = Number(process.env.SIMULATION_TAUX_ECHEC ?? 0);

  async imposerScenario(
    scenario: 'SUCCES' | 'SOLDE_INSUFFISANT' | 'DELAI_ATTENTE' | 'DOUBLE_DEBIT' | null,
    tauxEchec?: number,
  ): Promise<void> {
    this.scenario = scenario;
    if (tauxEchec !== undefined) {
      this.tauxEchec = Math.min(Math.max(tauxEchec, 0), 1);
    }
  }

  /** Lu et consommé par la passerelle au moment d'initier la transaction suivante. */
  async consommerScenarioImpose() {
    const scenario = this.scenario;
    this.scenario = null;
    return scenario;
  }

  /** Lu sans consommation (console d'administration). */
  async lireScenarioImpose() {
    return this.scenario;
  }

  async lireTauxEchec(): Promise<number> {
    return this.tauxEchec;
  }

  etatCourant() {
    return { scenarioImpose: this.scenario, tauxEchec: this.tauxEchec };
  }
}
