import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AccesRefuse, ErreurMetier, Introuvable, Telephone } from '@ecocollecte/noyau';
import {
  AnnulationDemandeSchema,
  ConfirmationDemandeSchema,
  CreationDemandeSchema,
  FiltreDemandesSchema,
  SouscriptionAbonnementSchema,
} from '@ecocollecte/contrats';
import type { DemandeDTO, EvenementCalendrierDTO, FormuleDTO, AbonnementDTO, PageDTO } from '@ecocollecte/contrats';
import { valider } from '../../../commun/valider';
import { GardeJeton, UtilisateurCourant } from '../../../commun/garde';
import type { Domicile } from '../../identite/domaine/entites';
import { DEPOT_DOMICILES } from '../../identite/domaine/ports';
import type { DepotDomiciles } from '../../identite/domaine/ports';
import {
  EncaisserDemande as EncaisserDemandeClasse,
  PayerAbonnement as PayerAbonnementClasse,
} from '../../paiement/application/cas-utilisation';
import type { LectureQuartiersDemande } from '../domaine/ports';
import { LECTURE_QUARTIERS_DEMANDE } from '../domaine/ports';
import type { DemandeCollecte, Abonnement } from '../domaine/entites';
import {
  AnnulerDemande,
  ConfirmerDemande,
  ConsulterCalendrier,
  ConsulterDemande,
  ConsulterDemandes,
  ConsulterFormules,
  CreerDemande,
  ModifierAbonnement,
  RenouvelerAbonnement,
  ReporterDemande,
  SInscrirePassage,
  SouscrireAbonnement,
} from '../application/cas-utilisation';

/* ---------------------------------------------------------------------------
 * Contrôleurs du module Demande — UC-04 à UC-08.
 * ------------------------------------------------------------------------- */

@Controller('demandes')
@UseGuards(GardeJeton)
export class ControleurDemandes {
  constructor(
    private readonly creerDemande: CreerDemande,
    private readonly consulterDemande: ConsulterDemande,
    private readonly consulterDemandes: ConsulterDemandes,
    private readonly reporterDemande: ReporterDemande,
    private readonly annulerDemande: AnnulerDemande,
    private readonly confirmerDemande: ConfirmerDemande,
    private readonly encaisserDemande: EncaisserDemandeClasse,
    @Inject(DEPOT_DOMICILES) private readonly domiciles: DepotDomiciles,
    @Inject(LECTURE_QUARTIERS_DEMANDE) private readonly quartiers: LectureQuartiersDemande,
  ) {}

  /** POST /demandes — UC-04 (avec initiation de paiement lorsque la demande est payable à l'unité). */
  @Post()
  async creer(
    @UtilisateurCourant() courant: { id: string; role: string; telephone: string },
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    const donnees = valider(CreationDemandeSchema, corps);
    const domicile = await this.exigerDomicile(courant.id, donnees.domicileId);

    const demande = await this.creerDemande.executer(
      { id: courant.id, telephone: Telephone.creer(courant.telephone) },
      {
        domicileId: donnees.domicileId,
        position: domicile.position,
        creneau: donnees.creneau
          ? { debut: new Date(donnees.creneau.debut), fin: new Date(donnees.creneau.fin) }
          : undefined,
        immediate: donnees.immediate ?? false,
        quantiteEstimee: donnees.quantiteEstimee,
      },
    );

    // Initiation du paiement à l'unité (règle 4 : diffusion après encaissement).
    let paiement = null;
    if (!demande.lireMontant().estNul() && donnees.moyenPaiement) {
      paiement = await this.encaisserDemande.executer(
        { id: courant.id, telephone: Telephone.creer(courant.telephone) },
        { id: demande.id, montant: demande.lireMontant() },
        donnees.moyenPaiement,
      );
    }
    return { donnees: { demande: await versDemandeDTO(demande, this.quartiers), paiement } };
  }

  /** GET /demandes/:id — UC-07 (consultation). */
  @Get(':id')
  async consulter(@UtilisateurCourant() courant: { id: string; role: string }, @Param('id') id: string) {
    const demande = await this.consulterDemande.executer(id);
    if (courant.role === 'MENAGE' && demande.menageId !== courant.id) {
      throw new AccesRefuse();
    }
    return { donnees: await versDemandeDTO(demande, this.quartiers) };
  }

  /** GET /demandes?statut=&quartier= — historique ménage / supervision. */
  @Get()
  async lister(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Query() requete: Record<string, string>,
  ) {
    const brut = { ...requete };
    delete brut.page;
    delete brut.taille;
    const filtreBrut = Object.keys(brut).length > 0 ? valider(FiltreDemandesSchema, brut) : undefined;
    const filtre = filtreBrut
      ? {
          statut: filtreBrut.statut,
          quartierId: filtreBrut.quartier,
          menageId: filtreBrut.menage,
        }
      : undefined;
    let demandes = await this.consulterDemandes.executer(filtre);
    if (courant.role === 'MENAGE') {
      demandes = demandes.filter((d) => d.menageId === courant.id);
    }
    const page: PageDTO<DemandeDTO> = {
      elements: await Promise.all(demandes.map((d) => versDemandeDTO(d, this.quartiers))),
      total: demandes.length,
      page: 1,
      taille: demandes.length,
    };
    return { donnees: page };
  }

  /** PATCH /demandes/:id — report du créneau. */
  @Patch(':id')
  async reporter(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Param('id') id: string,
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    const donnees = valider(CreationDemandeSchema.pick({ creneau: true }), corps);
    if (!donnees.creneau) {
      throw new ErreurMetier('CRENEAU_INVALIDE', 'Un créneau est requis pour reporter une demande.');
    }
    const demande = await this.reporterDemande.executer(courant.id, id, {
      debut: new Date(donnees.creneau.debut),
      fin: new Date(donnees.creneau.fin),
    });
    return { donnees: await versDemandeDTO(demande, this.quartiers) };
  }

  /** POST /demandes/:id/annuler. */
  @Post(':id/annuler')
  async annuler(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Param('id') id: string,
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    const donnees = valider(AnnulationDemandeSchema, corps);
    const demande = await this.annulerDemande.executer(courant.id, id, donnees.motif);
    return { donnees: await versDemandeDTO(demande, this.quartiers) };
  }

  /** POST /demandes/:id/confirmer — UC-08. */
  @Post(':id/confirmer')
  async confirmer(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Param('id') id: string,
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    const donnees = valider(ConfirmationDemandeSchema, corps);
    const demande = await this.confirmerDemande.executer(courant.id, id, donnees.codeConfirmation);
    return { donnees: await versDemandeDTO(demande, this.quartiers) };
  }

  private async exigerDomicile(menageId: string, domicileId: string): Promise<Domicile> {
    const domicile = await this.domiciles.parId(domicileId);
    if (!domicile || domicile.menageId !== menageId) {
      throw new Introuvable('Domicile');
    }
    return domicile;
  }
}

@Controller()
@UseGuards(GardeJeton)
export class ControleurAbonnements {
  constructor(
    private readonly consulterFormules: ConsulterFormules,
    private readonly souscrireAbonnement: SouscrireAbonnement,
    private readonly renouvelerAbonnement: RenouvelerAbonnement,
    private readonly modifierAbonnement: ModifierAbonnement,
    private readonly consulterCalendrier: ConsulterCalendrier,
    private readonly sinscrirePassage: SInscrirePassage,
    private readonly payerAbonnement: PayerAbonnementClasse,
    @Inject(DEPOT_DOMICILES) private readonly domiciles: DepotDomiciles,
    @Inject(LECTURE_QUARTIERS_DEMANDE) private readonly quartiers: LectureQuartiersDemande,
  ) {}

  /** GET /formules — UC-06 (catalogue). */
  @Get('formules')
  async formules() {
    const formules = await this.consulterFormules.executer();
    return {
      donnees: formules.map<FormuleDTO>((f) => ({
        id: f.id,
        code: f.code,
        libelle: f.libelle,
        periodicite: f.periodicite,
        collectesIncluses: f.collectesIncluses,
        prix: f.prix.valeur,
      })),
    };
  }

  /** POST /abonnements — UC-06 (souscription + initiation du paiement). */
  @Post('abonnements')
  async souscrire(
    @UtilisateurCourant() courant: { id: string; role: string; telephone: string },
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    const donnees = valider(SouscriptionAbonnementSchema, corps);
    const domicile = await this.domiciles.parId(donnees.domicileId);
    if (!domicile || domicile.menageId !== courant.id) {
      throw new Introuvable('Domicile');
    }
    const { abonnement, montant } = await this.souscrireAbonnement.executer(courant.id, donnees);
    const paiement = await this.payerAbonnement.executer(
      { id: courant.id, telephone: Telephone.creer(courant.telephone) },
      { id: abonnement.id, montant },
      donnees.moyenPaiement,
    );
    return { donnees: { abonnement: versAbonnementDTO(abonnement), paiement } };
  }

  /** POST /abonnements/:id/renouveler. */
  @Post('abonnements/:id/renouveler')
  async renouveler(
    @UtilisateurCourant() courant: { id: string; role: string; telephone: string },
    @Param('id') id: string,
    @Body() corps: unknown,
  ) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    const donnees = valider(SouscriptionAbonnementSchema.pick({ moyenPaiement: true }), corps);
    const { abonnement, montant } = await this.renouvelerAbonnement.executer(courant.id, id);
    const paiement = await this.payerAbonnement.executer(
      { id: courant.id, telephone: Telephone.creer(courant.telephone) },
      { id: abonnement.id, montant },
      donnees.moyenPaiement,
    );
    return { donnees: { abonnement: versAbonnementDTO(abonnement), paiement } };
  }

  /** POST /abonnements/:id/suspendre. */
  @Post('abonnements/:id/suspendre')
  async suspendre(@UtilisateurCourant() courant: { id: string; role: string }, @Param('id') id: string) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    return { donnees: versAbonnementDTO(await this.modifierAbonnement.suspendre(courant.id, id)) };
  }

  /** DELETE /abonnements/:id. */
  @Delete('abonnements/:id')
  async supprimer(@UtilisateurCourant() courant: { id: string; role: string }, @Param('id') id: string) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    return { donnees: versAbonnementDTO(await this.modifierAbonnement.terminer(courant.id, id)) };
  }

  /** GET /quartiers/:id/calendrier — UC-05. */
  @Get('quartiers/:id/calendrier')
  async calendrier(
    @UtilisateurCourant() courant: { id: string; role: string },
    @Param('id') quartierId: string,
  ) {
    const evenements = await this.consulterCalendrier.executer(quartierId, courant.id);
    const quartierNom = (await this.quartiers.nomDuQuartier(quartierId)) ?? '';
    return {
      donnees: evenements.map<EvenementCalendrierDTO>((e) => ({
        passageId: e.passageId,
        quartierId: e.quartierId,
        quartierNom,
        date: e.date,
        plage: e.plage,
        statut: e.statut as EvenementCalendrierDTO['statut'],
      })),
    };
  }

  /** POST /passages/:id/inscription — UC-05 (signaler sa présence). */
  @Post('passages/:id/inscription')
  async inscrire(@UtilisateurCourant() courant: { id: string; role: string }, @Param('id') passageId: string) {
    if (courant.role !== 'MENAGE') {
      throw new AccesRefuse();
    }
    const resultat = await this.sinscrirePassage.executer(courant.id, passageId);
    return { donnees: resultat };
  }
}

export async function versDemandeDTO(
  demande: DemandeCollecte,
  quartiers: LectureQuartiersDemande,
): Promise<DemandeDTO> {
  return {
    id: demande.id,
    menageId: demande.menageId,
    domicileId: demande.domicileId,
    quartierId: demande.quartierId,
    quartierNom: (await quartiers.nomDuQuartier(demande.quartierId)) ?? '',
    type: demande.type,
    statut: demande.lireStatut(),
    creneau: {
      debut: demande.lireCreneau().debut.toISOString(),
      fin: demande.lireCreneau().fin.toISOString(),
    },
    immediate: demande.immediate,
    quantiteEstimee: demande.lireQuantiteEstimee(),
    montant: demande.lireMontant().valeur,
    grilleVersion: demande.grilleVersion,
    collecteurId: demande.lireCollecteurId() ?? undefined,
    diffuseeAuxCollecteurs: demande.estDiffuseeAuxCollecteurs(),
    creeLe: demande.creeLe.toISOString(),
  };
}

export function versAbonnementDTO(abonnement: Abonnement): AbonnementDTO {
  return {
    id: abonnement.id,
    menageId: abonnement.menageId,
    domicileId: abonnement.domicileId,
    formule: {
      id: abonnement.formule.id,
      code: abonnement.formule.code,
      libelle: abonnement.formule.libelle,
      periodicite: abonnement.formule.periodicite,
      collectesIncluses: abonnement.formule.collectesIncluses,
      prix: abonnement.formule.prix.valeur,
    },
    debut: abonnement.debut.toISOString(),
    fin: abonnement.lireFin().toISOString(),
    statut: abonnement.lireStatut(),
    collectesRestantes: abonnement.lireCollectesRestantes(),
  };
}
