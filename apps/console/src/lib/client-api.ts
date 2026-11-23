/*
 * Client API de la console web EcoCollecte.
 *
 * Conventions de l'API (déjà mises en œuvre côté serveur) :
 *  - base : NEXT_PUBLIC_API_URL (ex. http://localhost:3000/api/v1) ;
 *  - authentification : « Authorization: Bearer <jeton court> » ;
 *  - réponses réussies : { donnees: ... } ;
 *  - échecs : { code, message, details } avec codes métier.
 *
 * Le jeton et son jeton de rafraîchissement sont conservés dans le
 * localStorage ; une requête qui reçoit 401 tente UNE fois le rafraîchissement
 * puis rejoue l'appel avant d'abandonner la session.
 *
 * Les fonctions pures (construireUrl, extraireDonnees, traduireCorpsErreur)
 * sont testées unitairement sans réseau dans client-api.spec.ts.
 */

import type {
  CollecteurExploitationDTO,
  CreationCompte,
  CreationPassage,
  CreationQuartier,
  CreationTarif,
  DemandeDTO,
  EntreeJournalDTO,
  EtatIntegrationsDTO,
  ErreurApiDTO,
  IndicateursQuartierDTO,
  MiseAJourParametres,
  OuvertureQuartier,
  PanneauSimulation,
  ParametresDTO,
  PassagePlanifieDTO,
  PointSupervisionDTO,
  QuartierDTO,
  ReponseAuthDTO,
  SauvegardeDTO,
} from '@ecocollecte/contrats';

/** Valeurs de requête : les entrées vides, nulles ou indéfinies sont ignorées. */
export type ParametresRequete = Record<string, string | number | boolean | undefined | null>;

/** Valeur de repli lorsque NEXT_PUBLIC_API_URL n'est pas définie (développement local). */
const URL_API_DEVELOPPEMENT = 'http://localhost:3000/api/v1';

/** URL de l'API, lue exclusivement depuis l'environnement. */
export function lireUrlApi(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? URL_API_DEVELOPPEMENT;
}

/** Racine du serveur (sans le préfixe /api/v1) : sert au WebSocket temps réel. */
export function lireRacineServeur(): string {
  return lireUrlApi().replace(/\/api\/v1\/?$/, '');
}

/** Erreur typée de la console : conserve le code métier et le statut HTTP. */
export class ErreurConsole extends Error {
  readonly code: string;
  readonly statut: number;
  readonly details?: Record<string, unknown>;

  constructor(code: string, message: string, statut = 0, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ErreurConsole';
    this.code = code;
    this.statut = statut;
    this.details = details;
  }
}

/** Pure : assemble base, chemin et chaîne de requête sans doublon de barre oblique. */
export function construireUrl(base: string, chemin: string, parametres?: ParametresRequete): string {
  const basePropre = base.replace(/\/+$/, '');
  const cheminPropre = chemin.startsWith('/') ? chemin : `/${chemin}`;
  let url = cheminPropre === '' || cheminPropre === '/' ? basePropre : `${basePropre}${cheminPropre}`;
  const couples = Object.entries(parametres ?? {}).filter(
    ([, valeur]) => valeur !== undefined && valeur !== null && valeur !== '',
  );
  if (couples.length > 0) {
    const requete = couples
      .map(([cle, valeur]) => `${encodeURIComponent(cle)}=${encodeURIComponent(String(valeur))}`)
      .join('&');
    url = `${url}?${requete}`;
  }
  return url;
}

/** Pure : lit un corps JSON sans jamais lever (renvoie null si illisible). */
export function analyserCorps(texte: string): unknown {
  try {
    return JSON.parse(texte) as unknown;
  } catch {
    return null;
  }
}

/** Pure : extrait le champ « donnees » d'une réponse réussie. */
export function extraireDonnees<T>(corps: unknown): T {
  if (corps !== null && typeof corps === 'object' && 'donnees' in (corps as Record<string, unknown>)) {
    return (corps as { donnees: T }).donnees;
  }
  throw new ErreurConsole(
    'REPONSE_INATTENDUE',
    "La réponse de l'API ne contient pas le champ « donnees » attendu.",
  );
}

/** Messages français de repli lorsque le corps d'erreur est illisible. */
const MESSAGES_REPLI: Record<number, string> = {
  400: 'Requête invalide.',
  401: "Session expirée ou jeton d'accès manquant.",
  403: 'Accès refusé pour votre rôle.',
  404: 'Ressource introuvable.',
  409: 'Conflit : la ressource a été modifiée par ailleurs.',
  422: 'Données transmises invalides.',
  500: "Erreur interne de l'API.",
  502: 'Passerelle momentanément indisponible.',
  503: 'Service momentanément indisponible.',
};

/** Pure : traduit un échec HTTP en erreur typée de la console. */
export function traduireCorpsErreur(statut: number, corps: unknown): ErreurConsole {
  if (corps !== null && typeof corps === 'object' && 'code' in (corps as Record<string, unknown>)) {
    const brut = corps as Partial<ErreurApiDTO>;
    const code = typeof brut.code === 'string' && brut.code.length > 0 ? brut.code : 'REQUETE_INVALIDE';
    const message =
      typeof brut.message === 'string' && brut.message.length > 0
        ? brut.message
        : (MESSAGES_REPLI[statut] ?? `Échec de la requête (statut ${statut}).`);
    const details =
      brut.details !== null &&
      typeof brut.details === 'object' &&
      brut.details !== undefined
        ? (brut.details as Record<string, unknown>)
        : undefined;
    return new ErreurConsole(code, message, statut, details);
  }
  return new ErreurConsole(
    statut === 401 ? 'NON_AUTHENTIFIE' : 'REQUETE_INVALIDE',
    MESSAGES_REPLI[statut] ?? `Échec de la requête (statut ${statut}).`,
    statut,
  );
}

/* ---------------------------------------------------------------------------
 * Session locale (localStorage) — jeton court + jeton de rafraîchissement.
 * ------------------------------------------------------------------------- */

export interface SessionConsole {
  jeton: string;
  rafraichissement: string;
  role: 'MENAGE' | 'COLLECTEUR' | 'OPERATEUR' | 'ADMINISTRATEUR';
  utilisateurId: string;
  telephone: string;
  nom: string;
}

const CLE_SESSION = 'ecocollecte.session';

/** Accès au stockage du navigateur — null côté serveur ou si l'accès est refusé. */
function stockage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function lireSession(): SessionConsole | null {
  const brut = stockage()?.getItem(CLE_SESSION);
  if (!brut) {
    return null;
  }
  try {
    const analyse = JSON.parse(brut) as Partial<SessionConsole>;
    if (
      typeof analyse.jeton !== 'string' ||
      typeof analyse.rafraichissement !== 'string' ||
      typeof analyse.role !== 'string' ||
      typeof analyse.utilisateurId !== 'string'
    ) {
      return null;
    }
    return {
      jeton: analyse.jeton,
      rafraichissement: analyse.rafraichissement,
      role: analyse.role as SessionConsole['role'],
      utilisateurId: analyse.utilisateurId,
      telephone: typeof analyse.telephone === 'string' ? analyse.telephone : '',
      nom: typeof analyse.nom === 'string' ? analyse.nom : '',
    };
  } catch {
    return null;
  }
}

export function ecrireSession(session: SessionConsole): void {
  stockage()?.setItem(CLE_SESSION, JSON.stringify(session));
}

export function effacerSession(): void {
  stockage()?.removeItem(CLE_SESSION);
}

/* ---------------------------------------------------------------------------
 * Client authentifié.
 * ------------------------------------------------------------------------- */

interface OptionsRequete {
  methode?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  corps?: unknown;
  parametres?: ParametresRequete;
}

export class ClientConsole {
  private readonly base: string;

  constructor(base: string = lireUrlApi()) {
    this.base = base;
  }

  /** Requête authentifiée ; une erreur 401 déclenche un unique rafraîchissement. */
  private async requete<T>(chemin: string, options: OptionsRequete = {}, rejouee = false): Promise<T> {
    const session = lireSession();
    const entetes: Record<string, string> = { Accept: 'application/json' };
    if (options.corps !== undefined) {
      entetes['Content-Type'] = 'application/json';
    }
    if (session) {
      entetes['Authorization'] = `Bearer ${session.jeton}`;
    }
    let reponse: Response;
    try {
      reponse = await fetch(construireUrl(this.base, chemin, options.parametres), {
        method: options.methode ?? 'GET',
        headers: entetes,
        body: options.corps !== undefined ? JSON.stringify(options.corps) : undefined,
        cache: 'no-store',
      });
    } catch {
      throw new ErreurConsole(
        'RESEAU_INDISPONIBLE',
        "Impossible de joindre l'API EcoCollecte. Vérifiez qu'elle est démarrée et que NEXT_PUBLIC_API_URL est correct.",
      );
    }
    const texte = await reponse.text().catch(() => '');
    if (reponse.ok) {
      if (!texte) {
        throw new ErreurConsole('REPONSE_VIDE', "L'API a répondu avec un corps vide.");
      }
      const corps = analyserCorps(texte);
      if (corps === null) {
        throw new ErreurConsole('REPONSE_ILLISIBLE', "Réponse illisible renvoyée par l'API.");
      }
      return extraireDonnees<T>(corps);
    }
    if (reponse.status === 401 && session && !rejouee) {
      if (await this.tenterRafraichissement(session)) {
        return this.requete<T>(chemin, options, true);
      }
      effacerSession();
    }
    throw traduireCorpsErreur(reponse.status, texte ? analyserCorps(texte) : null);
  }

  /** Unique tentative de rafraîchissement du couple de jetons. */
  private async tenterRafraichissement(session: SessionConsole): Promise<boolean> {
    try {
      const reponse = await fetch(construireUrl(this.base, '/auth/rafraichir'), {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ rafraichissement: session.rafraichissement }),
        cache: 'no-store',
      });
      if (!reponse.ok) {
        return false;
      }
      const nouvelle = extraireDonnees<ReponseAuthDTO>(await reponse.json());
      ecrireSession({
        jeton: nouvelle.jeton,
        rafraichissement: nouvelle.rafraichissement,
        role: nouvelle.role,
        utilisateurId: nouvelle.utilisateurId,
        telephone: nouvelle.telephone,
        nom: nouvelle.nom,
      });
      return true;
    } catch {
      return false;
    }
  }

  /* -- Comptes et accès ---------------------------------------------------- */

  /** POST /auth/connexion — conserve la session locale et renvoie son rôle. */
  async connexion(telephone: string, motDePasse: string): Promise<SessionConsole> {
    const reponse = await this.requete<ReponseAuthDTO>('/auth/connexion', {
      methode: 'POST',
      corps: { telephone, motDePasse },
    });
    const session: SessionConsole = {
      jeton: reponse.jeton,
      rafraichissement: reponse.rafraichissement,
      role: reponse.role,
      utilisateurId: reponse.utilisateurId,
      telephone: reponse.telephone,
      nom: reponse.nom,
    };
    ecrireSession(session);
    return session;
  }

  deconnexion(): void {
    effacerSession();
  }

  /* -- Exploitation (opérateur) -------------------------------------------- */

  listerDemandes(statut?: string): Promise<DemandeDTO[]> {
    return this.requete<DemandeDTO[]>('/exploitation/demandes', {
      parametres: statut ? { statut } : undefined,
    });
  }

  affecterDemande(demandeId: string, collecteurId: string): Promise<{ demandeId: string; collecteurId: string }> {
    return this.requete<{ demandeId: string; collecteurId: string }>(
      `/exploitation/demandes/${encodeURIComponent(demandeId)}/affecter`,
      { methode: 'POST', corps: { collecteurId } },
    );
  }

  carteSupervision(): Promise<PointSupervisionDTO[]> {
    return this.requete<PointSupervisionDTO[]>('/exploitation/carte');
  }

  listerPassages(quartierId?: string): Promise<PassagePlanifieDTO[]> {
    return this.requete<PassagePlanifieDTO[]>('/exploitation/passages', {
      parametres: quartierId ? { quartier: quartierId } : undefined,
    });
  }

  creerPassage(donnees: CreationPassage): Promise<PassagePlanifieDTO> {
    return this.requete<PassagePlanifieDTO>('/exploitation/passages', {
      methode: 'POST',
      corps: donnees,
    });
  }

  publierPassage(passageId: string): Promise<PassagePlanifieDTO> {
    return this.requete<PassagePlanifieDTO>(
      `/exploitation/passages/${encodeURIComponent(passageId)}/publication`,
      { methode: 'POST', corps: {} },
    );
  }

  listerCollecteurs(): Promise<CollecteurExploitationDTO[]> {
    return this.requete<CollecteurExploitationDTO[]>('/exploitation/collecteurs');
  }

  suspendreCollecteur(collecteurId: string): Promise<{ collecteurId: string; suspendu: boolean }> {
    return this.requete<{ collecteurId: string; suspendu: boolean }>(
      `/exploitation/collecteurs/${encodeURIComponent(collecteurId)}/suspendre`,
      { methode: 'POST' },
    );
  }

  reactiverCollecteur(collecteurId: string): Promise<{ collecteurId: string; suspendu: boolean }> {
    return this.requete<{ collecteurId: string; suspendu: boolean }>(
      `/exploitation/collecteurs/${encodeURIComponent(collecteurId)}/reactiver`,
      { methode: 'POST' },
    );
  }

  /** Nouvelle version de grille tarifaire — renvoie la version créée. */
  creerTarif(donnees: CreationTarif): Promise<{ version: number; active: boolean }> {
    return this.requete<{ version: number; active: boolean }>('/exploitation/tarifs', {
      methode: 'POST',
      corps: donnees,
    });
  }

  indicateurs(quartierId: string): Promise<IndicateursQuartierDTO> {
    return this.requete<IndicateursQuartierDTO>('/exploitation/indicateurs', {
      parametres: { quartier: quartierId },
    });
  }

  /* -- Administration (administrateur) ------------------------------------- */

  creerCompte(donnees: CreationCompte): Promise<{ id: string }> {
    return this.requete<{ id: string }>('/admin/comptes', { methode: 'POST', corps: donnees });
  }

  changerStatutCompte(compteId: string, statut: 'ACTIF' | 'SUSPENDU'): Promise<{ compteId: string; statut: string }> {
    return this.requete<{ compteId: string; statut: string }>(`/admin/comptes/${encodeURIComponent(compteId)}`, {
      methode: 'PATCH',
      corps: { statut },
    });
  }

  listerQuartiers(): Promise<QuartierDTO[]> {
    return this.requete<QuartierDTO[]>('/admin/quartiers');
  }

  creerQuartier(donnees: CreationQuartier): Promise<QuartierDTO> {
    return this.requete<QuartierDTO>('/admin/quartiers', { methode: 'POST', corps: donnees });
  }

  ouvrirQuartier(quartierId: string, donnees: OuvertureQuartier): Promise<QuartierDTO> {
    return this.requete<QuartierDTO>(`/admin/quartiers/${encodeURIComponent(quartierId)}/ouvrir`, {
      methode: 'POST',
      corps: donnees,
    });
  }

  lireParametres(): Promise<ParametresDTO> {
    return this.requete<ParametresDTO>('/admin/parametres');
  }

  enregistrerParametres(donnees: MiseAJourParametres): Promise<ParametresDTO> {
    return this.requete<ParametresDTO>('/admin/parametres', { methode: 'PATCH', corps: donnees });
  }

  etatIntegrations(): Promise<EtatIntegrationsDTO> {
    return this.requete<EtatIntegrationsDTO>('/admin/integrations/etat');
  }

  /** Panneau de simulation : scénario imposé et/ou taux d'échec aléatoire. */
  piloterSimulation(donnees: PanneauSimulation): Promise<{ scenario: string | null; tauxEchec: number }> {
    return this.requete<{ scenario: string | null; tauxEchec: number }>('/admin/integrations/simulation', {
      methode: 'POST',
      corps: donnees,
    });
  }

  journaux(action?: string): Promise<EntreeJournalDTO[]> {
    return this.requete<EntreeJournalDTO[]>('/admin/journaux', {
      parametres: action ? { action } : undefined,
    });
  }

  listerSauvegardes(): Promise<SauvegardeDTO[]> {
    return this.requete<SauvegardeDTO[]>('/admin/sauvegardes');
  }

  lancerSauvegarde(): Promise<{ id: string; statut: string; tailleMo: number }> {
    return this.requete<{ id: string; statut: string; tailleMo: number }>('/admin/sauvegardes', {
      methode: 'POST',
    });
  }
}

/** Instance partagée de la console (l'URL est lue dans l'environnement). */
export const apiConsole = new ClientConsole();
