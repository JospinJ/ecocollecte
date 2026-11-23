import { Body, Controller, Get, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AccesRefuse } from '@ecocollecte/noyau';
import {
  CreationCompteSchema,
  CreationQuartierSchema,
  MiseAJourCompteSchema,
  MiseAJourParametresSchema,
  OuvertureQuartierSchema,
  PanneauSimulationSchema,
} from '@ecocollecte/contrats';
import type { EntreeJournalDTO, EtatIntegrationsDTO, ParametresDTO, QuartierDTO, SauvegardeDTO } from '@ecocollecte/contrats';
import { valider } from '../../../commun/valider';
import { GardeJeton, UtilisateurCourant } from '../../../commun/garde';
import { CONFIGURATION_SIMULATION } from '../../paiement/domaine/ports';
import type { ConfigurationSimulation } from '../../paiement/domaine/ports';
import { SERVICE_OTP } from '../../identite/domaine/ports';
import type { ServiceOtp } from '../../identite/domaine/ports';
import { DEPOT_NOTIFICATIONS } from '../../../transverses/notification/domaine/ports';
import type { DepotNotifications } from '../../../transverses/notification/domaine/ports';
import { JOURNAL_AUDIT } from '../../../transverses/audit/domaine/ports';
import { DEPOT_SAUVEGARDES } from '../domaine/ports';
import type { JournalAudit } from '../../../transverses/audit/domaine/ports';
import {
  ConsulterEtatIntegrations,
  ConsulterJournaux,
  GererComptes,
  GererParametres,
  GererQuartiers,
  PiloterSimulation,
} from '../application/cas-utilisation';
import type { Quartier } from '../domaine/entites';

/* Contrôleurs de l'administration — UC-21 à UC-24 (administrateur). */

function exigerAdministrateur(role: string): void {
  if (role !== 'ADMINISTRATEUR') {
    throw new AccesRefuse();
  }
}

@Controller('admin')
@UseGuards(GardeJeton)
export class ControleurAdministration {
  constructor(
    private readonly gererComptes: GererComptes,
    private readonly gererQuartiers: GererQuartiers,
    private readonly gererParametres: GererParametres,
    private readonly consulterJournaux: ConsulterJournaux,
    private readonly piloterSimulation: PiloterSimulation,
    private readonly consulterEtatIntegrations: ConsulterEtatIntegrations,
    @Inject(DEPOT_SAUVEGARDES) private readonly depotSauvegardes: { lister(): Promise<Array<{ id: string; emisLe: Date; tailleMo: number; statut: string }>>; lancer(): Promise<{ id: string; statut: string; tailleMo: number }> },
    @Inject(JOURNAL_AUDIT) private readonly journal: JournalAudit,
  ) {}

  /** POST /admin/comptes — UC-21. */
  @Post('comptes')
  async creerCompte(
    @UtilisateurCourant() courant: { id: string; role: string; nom: string },
    @Body() corps: unknown,
  ) {
    exigerAdministrateur(courant.role);
    const donnees = valider(CreationCompteSchema, corps);
    return { donnees: await this.gererComptes.creer({ id: courant.id, nom: courant.nom }, donnees) };
  }

  /** PATCH /admin/comptes/:id — UC-21 (habilitation). */
  @Patch('comptes/:id')
  async habiliter(
    @UtilisateurCourant() courant: { id: string; role: string; nom: string },
    @Param('id') id: string,
    @Body() corps: unknown,
  ) {
    exigerAdministrateur(courant.role);
    const donnees = valider(MiseAJourCompteSchema, corps);
    if (donnees.statut) {
      return {
        donnees: await this.gererComptes.habiliter({ id: courant.id, nom: courant.nom }, id, donnees.statut),
      };
    }
    return { donnees: { id, modifie: true } };
  }

  /** POST /admin/quartiers — UC-22 (tracé des limites sur carte). */
  @Post('quartiers')
  async creerQuartier(
    @UtilisateurCourant() courant: { id: string; role: string; nom: string },
    @Body() corps: unknown,
  ) {
    exigerAdministrateur(courant.role);
    const donnees = valider(CreationQuartierSchema, corps);
    const quartier = await this.gererQuartiers.creer({ id: courant.id, nom: courant.nom }, donnees);
    return { donnees: versQuartierDTO(quartier) };
  }

  /** GET /admin/quartiers — UC-22. */
  @Get('quartiers')
  async quartiers(@UtilisateurCourant() courant: { role: string }) {
    exigerAdministrateur(courant.role);
    const quartiers = await this.gererQuartiers.lister();
    return { donnees: quartiers.map(versQuartierDTO) };
  }

  /** POST /admin/quartiers/:id/ouvrir — UC-22 (ouverture/fermeture). */
  @Post('quartiers/:id/ouvrir')
  async ouvrirQuartier(
    @UtilisateurCourant() courant: { id: string; role: string; nom: string },
    @Param('id') id: string,
    @Body() corps: unknown,
  ) {
    exigerAdministrateur(courant.role);
    const donnees = valider(OuvertureQuartierSchema, corps);
    const quartier = await this.gererQuartiers.ouvrir(
      { id: courant.id, nom: courant.nom },
      id,
      donnees.ouvertAuService,
    );
    return { donnees: versQuartierDTO(quartier) };
  }

  /** GET /admin/parametres — UC-22. */
  @Get('parametres')
  async parametres(@UtilisateurCourant() courant: { role: string }) {
    exigerAdministrateur(courant.role);
    return { donnees: await this.gererParametres.consulter() };
  }

  /** PATCH /admin/parametres — UC-22. */
  @Patch('parametres')
  async modifierParametres(@UtilisateurCourant() courant: { role: string }, @Body() corps: unknown) {
    exigerAdministrateur(courant.role);
    const donnees = valider(MiseAJourParametresSchema, corps);
    return { donnees: await this.gererParametres.mettreAJour(donnees) };
  }

  /** GET /admin/integrations/etat — UC-23 (état + codes OTP + panneau). */
  @Get('integrations/etat')
  async etatIntegrations(@UtilisateurCourant() courant: { role: string }) {
    exigerAdministrateur(courant.role);
    const etat = await this.consulterEtatIntegrations.executer();
    return { donnees: etat as EtatIntegrationsDTO };
  }

  /** POST /admin/integrations/simulation — panneau de simulation (section 5.1). */
  @Post('integrations/simulation')
  async simulation(@UtilisateurCourant() courant: { role: string }, @Body() corps: unknown) {
    exigerAdministrateur(courant.role);
    const donnees = valider(PanneauSimulationSchema, corps);
    return { donnees: await this.piloterSimulation.executer(donnees.scenario ?? null, donnees.tauxEchec) };
  }

  /** GET /admin/journaux — UC-24. */
  @Get('journaux')
  async journaux(
    @UtilisateurCourant() courant: { role: string },
    @Query() requete: Record<string, string>,
  ) {
    exigerAdministrateur(courant.role);
    const entrees = await this.consulterJournaux.executer(
      requete['action'] ? { action: requete['action'] } : undefined,
    );
    return {
      donnees: entrees.map<EntreeJournalDTO>((entree) => ({
        id: `${entree.acteurId}-${entree.horodatage.getTime()}`,
        acteurId: entree.acteurId,
        acteurNom: entree.acteurNom,
        action: entree.action,
        cible: entree.cible,
        valeurAvant: entree.valeurAvant,
        valeurApres: entree.valeurApres,
        horodatage: entree.horodatage.toISOString(),
      })),
    };
  }

  /** GET /admin/sauvegardes — UC-24. */
  @Get('sauvegardes')
  async listerSauvegardes(@UtilisateurCourant() courant: { role: string }) {
    exigerAdministrateur(courant.role);
    const lignes = await this.depotSauvegardes.lister();
    return {
      donnees: lignes.map<SauvegardeDTO>((l) => ({
        id: l.id,
        emisLe: l.emisLe.toISOString(),
        tailleMo: l.tailleMo,
        statut: l.statut as SauvegardeDTO['statut'],
      })),
    };
  }

  /** POST /admin/sauvegardes — UC-24 (lancement). */
  @Post('sauvegardes')
  async lancerSauvegarde(@UtilisateurCourant() courant: { role: string }) {
    exigerAdministrateur(courant.role);
    const resultat = await this.depotSauvegardes.lancer();
    return { donnees: resultat };
  }
}

function versQuartierDTO(quartier: Quartier): QuartierDTO {
  return {
    id: quartier.id,
    nom: quartier.lireNom(),
    ouvertAuService: quartier.estOuvertAuService(),
    limites: quartier.versDonnees().limites as QuartierDTO['limites'],
  };
}
