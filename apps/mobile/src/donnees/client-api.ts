import Constants from 'expo-constants';
import type {
  AbonnementDTO,
  Connexion,
  CreationDemande,
  CreationDomicile,
  DomicileDTO,
  EvenementCalendrierDTO,
  Evaluation,
  ErreurApiDTO,
  FormuleDTO,
  InitiationPaiement,
  Inscription,
  LotSynchronisation,
  LotSynchronisationReponseDTO,
  MissionDTO,
  MiseAJourProfil,
  OperationPointsDTO,
  PageDTO,
  PaiementDTO,
  CompteRecompenseDTO,
  ProfilMenageDTO,
  RecompenseDTO,
  ReponseAuthDTO,
  DemandeDTO,
  FiltreDemandes,
  SouscriptionAbonnement,
  UtilisateurDTO,
  VerificationOtp,
} from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * Client HTTP de l'API EcoCollecte — base /api/v1.
 *  - en-tête « Authorization: Bearer <jeton> » automatique ;
 *  - rafraîchissement automatique par POST /auth/rafraichir lorsqu'un jeton
 *    expire, puis rejeu de la requête (une seule tentative) ;
 *  - erreurs systématiquement traduites en ErreurApi { code, message, details } ;
 *  - toute écriture peut porter un en-tête « Idempotency-Key » (règle n° 12).
 * ------------------------------------------------------------------------- */

/** Erreur réseau typée, image exacte du contrat { code, message, details }. */
export class ErreurApi extends Error implements ErreurApiDTO {
  constructor(
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
    readonly statut?: number,
  ) {
    super(message);
    this.name = 'ErreurApi';
  }
}

export interface PaireJetons {
  jeton: string;
  rafraichissement: string;
}

/** Dépôt des jetons : le client y lit et y écrit la paire courante. */
export interface DepotJetons {
  lire(): PaireJetons | null;
  enregistrer(paire: PaireJetons): void;
}

const ADRESSE_PAR_DEFAUT = 'http://localhost:3000/api/v1';

type Recuperation = (entree: string, init?: RequestInit) => Promise<Response>;

export class ClientApi {
  private baseUrl: string;
  private readonly depotJetons: DepotJetons | null;
  private readonly recuperer: Recuperation;

  constructor(options: { baseUrl?: string; depotJetons?: DepotJetons; recuperation?: Recuperation } = {}) {
    const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string };
    this.baseUrl = (
      options.baseUrl ??
      extra.apiUrl ??
      process.env.EXPO_PUBLIC_API_URL ??
      ADRESSE_PAR_DEFAUT
    ).replace(/\/$/, '');
    this.depotJetons = options.depotJetons ?? null;
    this.recuperer = options.recuperation ?? ((entree, init) => fetch(entree, init));
  }

  /** Adresse de l'API utilisée (affichée et modifiable sur les écrans de connexion). */
  adresseServeur(): string {
    return this.baseUrl;
  }

  /** Change l'adresse de l'API sans recompiler l'APK (réseau local différent). */
  definirAdresseServeur(adresse: string): void {
    this.baseUrl = adresse.trim().replace(/\/$/, '');
  }

  /** Définit la paire de jetons courante (après connexion ou rafraîchissement). */
  configurerJetons(paire: PaireJetons): void {
    this.depotJetons?.enregistrer(paire);
  }

  /* --- Cœur HTTP ---------------------------------------------------------- */

  private async demander<T>(
    chemin: string,
    init: RequestInit,
    cleIdempotence?: string,
    tentativeRafraichissement = false,
  ): Promise<T> {
    const jetons = this.depotJetons?.lire() ?? null;
    const entetes: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (jetons) {
      entetes.Authorization = `Bearer ${jetons.jeton}`;
    }
    if (cleIdempotence) {
      entetes['Idempotency-Key'] = cleIdempotence;
    }

    let reponse: Response;
    try {
      reponse = await this.recuperer(`${this.baseUrl}${chemin}`, { ...init, headers: entetes });
    } catch {
      throw new ErreurApi('RESEAU_INDISPONIBLE', 'Réseau indisponible.', undefined, 0);
    }

    if (reponse.status === 401 && !tentativeRafraichissement && jetons?.rafraichissement) {
      const rafraichie = await this.tenterRafraichissement(jetons.rafraichissement);
      if (rafraichie) {
        return this.demander<T>(chemin, init, cleIdempotence, true);
      }
    }

    const corpsTexte = await reponse.text();
    if (!reponse.ok) {
      throw traduireErreur(reponse.status, corpsTexte);
    }
    const corps = corpsTexte ? (JSON.parse(corpsTexte) as unknown) : null;
    const donnees = (corps as { donnees?: unknown } | null)?.donnees ?? corps;
    return donnees as T;
  }

  /** POST /auth/rafraichir — renouvelle la paire de jetons. */
  private async tenterRafraichissement(rafraichissement: string): Promise<boolean> {
    try {
      const reponse = await this.recuperer(`${this.baseUrl}/auth/rafraichir`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rafraichissement }),
      });
      if (!reponse.ok) {
        return false;
      }
      const corps = (await reponse.json()) as { donnees?: PaireJetons };
      const paire = corps.donnees;
      if (!paire?.jeton) {
        return false;
      }
      this.configurerJetons(paire);
      return true;
    } catch {
      return false;
    }
  }

  protected async get<T>(chemin: string): Promise<T> {
    return this.demander<T>(chemin, { method: 'GET' });
  }

  protected async post<T>(chemin: string, corps?: unknown, cleIdempotence?: string): Promise<T> {
    return this.demander<T>(
      chemin,
      { method: 'POST', body: corps === undefined ? undefined : JSON.stringify(corps) },
      cleIdempotence,
    );
  }

  protected async patch<T>(chemin: string, corps?: unknown): Promise<T> {
    return this.demander<T>(chemin, { method: 'PATCH', body: JSON.stringify(corps) });
  }

  protected async supprimer<T>(chemin: string): Promise<T> {
    return this.demander<T>(chemin, { method: 'DELETE' });
  }

  /* --- Authentification --------------------------------------------------- */

  inscription(corp: Inscription): Promise<{ utilisateurId: string; telephone: string; codeOtpDemo?: string }> {
    return this.post('/auth/inscription', corp);
  }

  verifierOtp(corp: VerificationOtp): Promise<{ verifie: boolean; codeDemo?: string }> {
    return this.post('/auth/otp/verifier', corp);
  }

  connexion(corp: Connexion): Promise<ReponseAuthDTO> {
    return this.post('/auth/connexion', corp);
  }

  rafraichirJetons(rafraichissement: string): Promise<PaireJetons> {
    return this.post('/auth/rafraichir', { rafraichissement });
  }

  /* --- Ménage ------------------------------------------------------------ */

  profil(): Promise<ReponseProfil> {
    return this.get('/menages/moi');
  }

  modifierProfil(corp: MiseAJourProfil): Promise<ReponseProfil> {
    return this.patch('/menages/moi', corp);
  }

  domiciles(): Promise<DomicileDTO[]> {
    return this.get('/menages/moi/domiciles');
  }

  creerDomicile(corp: CreationDomicile, cleIdempotence?: string): Promise<DomicileDTO> {
    return this.post('/menages/moi/domiciles', corp, cleIdempotence);
  }

  /* --- Demandes ---------------------------------------------------------- */

  creerDemande(corp: CreationDemande, cleIdempotence?: string): Promise<ReponseCreationDemande> {
    return this.post('/demandes', corp, cleIdempotence);
  }

  consulterDemande(id: string): Promise<DemandeDTO> {
    return this.get(`/demandes/${encodeURIComponent(id)}`);
  }

  listerDemandes(filtre?: Partial<FiltreDemandes>): Promise<PageDTO<DemandeDTO>> {
    const parametres = new URLSearchParams();
    if (filtre?.statut) {
      parametres.set('statut', filtre.statut);
    }
    if (filtre?.quartier) {
      parametres.set('quartier', filtre.quartier);
    }
    const requete = parametres.toString();
    return this.get(`/demandes${requete ? `?${requete}` : ''}`);
  }

  annulerDemande(id: string, motif: string): Promise<DemandeDTO> {
    return this.post(`/demandes/${encodeURIComponent(id)}/annuler`, { motif });
  }

  confirmerDemande(id: string, codeConfirmation: string): Promise<DemandeDTO> {
    return this.post(`/demandes/${encodeURIComponent(id)}/confirmer`, { codeConfirmation });
  }

  evaluerDemande(id: string, corp: Evaluation): Promise<{ id: string; note: number }> {
    return this.post(`/demandes/${encodeURIComponent(id)}/evaluer`, corp);
  }

  /* --- Abonnements, calendrier ------------------------------------------- */

  formules(): Promise<FormuleDTO[]> {
    return this.get('/formules');
  }

  souscrireAbonnement(
    corp: SouscriptionAbonnement,
    cleIdempotence?: string,
  ): Promise<{ abonnement: AbonnementDTO; paiement: PaiementDTO }> {
    return this.post('/abonnements', corp, cleIdempotence);
  }

  calendrierQuartier(quartierId: string): Promise<EvenementCalendrierDTO[]> {
    return this.get(`/quartiers/${encodeURIComponent(quartierId)}/calendrier`);
  }

  inscrirePassage(passageId: string): Promise<unknown> {
    return this.post(`/passages/${encodeURIComponent(passageId)}/inscription`);
  }

  /* --- Paiements, points, récompenses ------------------------------------ */

  initierPaiement(corp: InitiationPaiement): Promise<PaiementDTO> {
    return this.post('/paiements', corp);
  }

  consulterPaiement(id: string): Promise<PaiementDTO> {
    return this.get(`/paiements/${encodeURIComponent(id)}`);
  }

  /** Profil du ménage connecté — GET /menages/moi (role MENAGE exigé). */
  async profilMenage(): Promise<ProfilMenageDTO> {
    const profil = await this.profil();
    if (profil.role !== 'MENAGE') {
      throw new ErreurApi('ACCES_REFUSE', "Ce compte n'est pas un compte ménage.", undefined, 403);
    }
    return profil;
  }

  /**
   * Solde de points — le point d'entrée GET /points/solde n'existe pas :
   * le solde voyage dans GET /menages/moi (champ soldePoints du ProfilMenageDTO).
   */
  async soldePoints(): Promise<CompteRecompenseDTO> {
    const profil = await this.profilMenage();
    return {
      menageId: profil.id,
      solde: profil.soldePoints,
      cumulTotal: profil.soldePoints,
    };
  }

  historiquePoints(): Promise<OperationPointsDTO[]> {
    return this.get('/points/historique');
  }

  recompenses(): Promise<RecompenseDTO[]> {
    return this.get('/recompenses');
  }

  utiliserRecompense(code: string): Promise<unknown> {
    return this.post(`/recompenses/${encodeURIComponent(code)}/utiliser`);
  }

  /* --- Collecteur -------------------------------------------------------- */

  basculerDisponibilite(
    disponible: boolean,
    cleIdempotence?: string,
  ): Promise<{ collecteurId: string; disponible: boolean }> {
    return this.post('/collecteurs/moi/disponibilite', { disponible }, cleIdempotence);
  }

  missions(): Promise<MissionDTO[]> {
    return this.get('/collecteurs/moi/missions');
  }

  performances(): Promise<PerformancesDTO> {
    return this.get('/collecteurs/moi/performances');
  }

  accepterMission(id: string): Promise<{ demandeId: string; collecteurId: string; statut: string }> {
    return this.post(`/missions/${encodeURIComponent(id)}/accepter`);
  }

  refuserMission(id: string): Promise<{ refusee: boolean }> {
    return this.post(`/missions/${encodeURIComponent(id)}/refuser`);
  }

  /** Routage réservé au démarrage d'une mission (économie du quota Geoapify). */
  itineraireMission(id: string): Promise<ReponseItineraire> {
    return this.get(`/missions/${encodeURIComponent(id)}/itineraire`);
  }

  /* --- Synchronisation hors ligne ---------------------------------------- */

  /** Rejoue un lot d'opérations terrain avec la clé d'idempotence du lot. */
  envoyerLotSynchronisation(
    lot: LotSynchronisation,
    cleIdempotence: string,
  ): Promise<LotSynchronisationReponseDTO> {
    return this.post('/synchronisation', lot, cleIdempotence);
  }
}

/** Profil complet selon le rôle (ménage enrichi de ses domiciles et points). */
export type ReponseProfil = ProfilMenageDTO | UtilisateurDTO;

export interface ReponseCreationDemande {
  demande: DemandeDTO;
  paiement: PaiementDTO | null;
}

export interface PerformancesDTO {
  collectes: number;
  quantiteTotale: number;
  aVerifier: number;
}

export interface ItineraireDTO {
  distanceMetres: number;
  dureeSecondes: number;
  points: Array<[number, number]>;
}

export interface ReponseItineraire {
  collecteurId: string;
  itineraire: ItineraireDTO | null;
}

/** Traduit le corps d'erreur HTTP ({ code, message, details }) en ErreurApi. */
function traduireErreur(statut: number, corpsTexte: string): ErreurApi {
  try {
    const corps = JSON.parse(corpsTexte) as ErreurApiDTO;
    if (corps && typeof corps.code === 'string') {
      return new ErreurApi(corps.code, corps.message ?? 'Erreur inconnue.', corps.details, statut);
    }
  } catch {
    /* corps non JSON : repli générique */
  }
  return new ErreurApi(
    'ERREUR_HTTP',
    statut >= 500 ? "Le service EcoCollecte est momentanément indisponible." : 'Requête refusée par le service.',
    undefined,
    statut,
  );
}
