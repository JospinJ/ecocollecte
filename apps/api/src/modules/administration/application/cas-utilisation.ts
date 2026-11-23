import { Introuvable, nouvelIdentifiant } from '@ecocollecte/noyau';
import type { Horloge } from '@ecocollecte/noyau';
import type { EntreeJournal, JournalAudit } from '../../../transverses/audit/domaine/ports';
import type { ScenarioSimulation } from '../../paiement/domaine/ports';
import type { ConfigurationSimulation } from '../../paiement/domaine/ports';
import type { ServiceOtp } from '../../identite/domaine/ports';
import { Quartier } from '../domaine/entites';
import type { DepotParametres, DepotQuartiers, GestionComptes } from '../domaine/ports';

/* ---------------------------------------------------------------------------
 * UC-21 à UC-24 — comptes et habilitations, quartiers, paramètres,
 * intégrations (panneau de simulation), journaux, sauvegardes.
 * Toute opération sensible est journalisée (règle n° 16).
 * ------------------------------------------------------------------------- */

/** UC-21 — gérer les comptes et les habilitations. */
export class GererComptes {
  constructor(
    private readonly comptes: GestionComptes,
    private readonly journal: JournalAudit,
    private readonly hachage: { hacher(motDePasse: string): Promise<string> },
    private readonly horloge: Horloge,
  ) {}

  async creer(acteur: { id: string; nom: string }, donnees: {
    nom: string;
    telephone: string;
    role: 'MENAGE' | 'COLLECTEUR' | 'OPERATEUR' | 'ADMINISTRATEUR';
    motDePasse: string;
    quartierId?: string;
    raisonSociale?: string;
    niveau?: 'STANDARD' | 'SENIOR';
  }) {
    const id = await this.comptes.creer({
      ...donnees,
      motDePasseHache: await this.hachage.hacher(donnees.motDePasse),
    });
    await this.journal.journaliser({
      acteurId: acteur.id,
      acteurNom: acteur.nom,
      action: 'COMPTE_CREATION',
      cible: id,
      valeurApres: JSON.stringify({ role: donnees.role, telephone: donnees.telephone }),
      horodatage: this.horloge.maintenant(),
    });
    return { id };
  }

  async habiliter(acteur: { id: string; nom: string }, compteId: string, statut: 'ACTIF' | 'SUSPENDU') {
    const modifie = await this.comptes.changerStatut(compteId, statut);
    if (!modifie) {
      throw new Introuvable('Compte');
    }
    await this.journal.journaliser({
      acteurId: acteur.id,
      acteurNom: acteur.nom,
      action: 'COMPTE_HABILITATION',
      cible: compteId,
      valeurApres: statut,
      horodatage: this.horloge.maintenant(),
    });
    return { compteId, statut };
  }
}

/** UC-22 — gérer les quartiers et le paramétrage du service. */
export class GererQuartiers {
  constructor(
    private readonly quartiers: DepotQuartiers,
    private readonly journal: JournalAudit,
    private readonly horloge: Horloge,
  ) {}

  async creer(acteur: { id: string; nom: string }, donnees: {
    nom: string;
    limites: { type: 'Polygon'; coordinates: number[][][] };
  }) {
    const quartier = Quartier.creer(nouvelIdentifiant('qua'), donnees.nom, donnees.limites);
    await this.quartiers.enregistrer(quartier);
    await this.journal.journaliser({
      acteurId: acteur.id,
      acteurNom: acteur.nom,
      action: 'QUARTIER_CREATION',
      cible: quartier.id,
      valeurApres: donnees.nom,
      horodatage: this.horloge.maintenant(),
    });
    return quartier;
  }

  async ouvrir(acteur: { id: string; nom: string }, quartierId: string, ouvert: boolean) {
    const quartier = await this.quartiers.parId(quartierId);
    if (!quartier) {
      throw new Introuvable('Quartier');
    }
    const avant = quartier.estOuvertAuService();
    if (ouvert) {
      quartier.ouvrir();
    } else {
      quartier.fermer();
    }
    await this.quartiers.enregistrer(quartier);
    await this.journal.journaliser({
      acteurId: acteur.id,
      acteurNom: acteur.nom,
      action: 'QUARTIER_OUVERTURE',
      cible: quartierId,
      valeurAvant: String(avant),
      valeurApres: String(ouvert),
      horodatage: this.horloge.maintenant(),
    });
    return quartier;
  }

  async lister() {
    return this.quartiers.lister();
  }
}

/** UC-22 — paramètres généraux (seuils, délais, barème, heures de notification). */
export class GererParametres {
  constructor(private readonly parametres: DepotParametres) {}

  async consulter() {
    const tout = await this.parametres.tout();
    return {
      rayonVerificationMetres: (tout['rayonVerificationMetres'] as number) ?? 100,
      delaiConfirmationAutomatiqueHeures: (tout['delaiConfirmationAutomatiqueHeures'] as number) ?? 24,
      baremePoints: (tout['baremePoints'] as { pointsParCollecte: number; pointsParEvaluation: number }) ?? {
        pointsParCollecte: 10,
        pointsParEvaluation: 5,
      },
      heureDebutNotifications: (tout['heuresNotifications'] as { debut?: number })?.debut ?? 6,
      heureFinNotifications: (tout['heuresNotifications'] as { fin?: number })?.fin ?? 22,
      paiementApresServiceParDefaut: (tout['paiementApresServiceParDefaut'] as boolean) ?? false,
    };
  }

  async mettreAJour(modifications: Record<string, unknown>) {
    for (const [cle, valeur] of Object.entries(modifications)) {
      await this.parametres.ecrire(cle, valeur);
    }
    return this.consulter();
  }
}

/** UC-23 — état des intégrations techniques, panneau de simulation compris. */
export class ConsulterEtatIntegrations {
  constructor(
    private readonly configuration: ConfigurationSimulation,
    private readonly otp: ServiceOtp,
    private readonly notifications: {
      listerRecentes(limite?: number): Promise<Array<{ destinataire: string; canal: string; message: string; emisLe: Date }>>;
    },
    private readonly passerelleActive: string,
  ) {}

  async executer() {
    return {
      passerellePaiementActive: this.passerelleActive,
      scenarioImpose: (await this.configuration.lireScenarioImpose()) ?? undefined,
      tauxEchec: await this.configuration.lireTauxEchec(),
      codesOtpRecents: this.otp.listerRecents().map((entree) => ({
        telephone: entree.telephone,
        code: entree.code,
        emisLe: entree.emisLe.toISOString(),
        consomme: entree.consomme,
      })),
      notificationsRecues: (await this.notifications.listerRecentes(20)).map((n) => ({
        destinataire: n.destinataire,
        canal: n.canal,
        message: n.message,
        emisLe: n.emisLe.toISOString(),
      })),
    };
  }
}

/** UC-23 — imposer un scénario à la prochaine transaction (panneau de simulation). */
export class PiloterSimulation {
  constructor(private readonly configuration: ConfigurationSimulation) {}

  async executer(scenario: ScenarioSimulation | null, tauxEchec?: number) {
    await this.configuration.imposerScenario(scenario, tauxEchec);
    return { scenario, tauxEchec };
  }
}

/** UC-24 — consulter les journaux d'audit. */
export class ConsulterJournaux {
  constructor(private readonly journal: JournalAudit) {}

  async executer(filtre?: { acteurId?: string; action?: string }) {
    return this.journal.consulter(filtre);
  }
}
