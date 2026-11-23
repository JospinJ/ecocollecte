import Constants from 'expo-constants';
import { create } from 'zustand';
import type { ReponseAuthDTO } from '@ecocollecte/contrats';

/* ---------------------------------------------------------------------------
 * État global (Zustand) : session ouverte, disponibilité du collecteur,
 * état de synchronisation (nombre d'opérations en attente, arbitrage).
 * ------------------------------------------------------------------------- */

/** Variante de compilation : 'menage' | 'collecteur' | 'unique' (les deux profils dans une APK). */
export type Variante = 'menage' | 'collecteur' | 'unique';

/** Lit la variante depuis la configuration Expo (extra.variante). */
export function lireVariante(): Variante {
  const extra = (Constants.expoConfig?.extra ?? {}) as { variante?: string };
  const variante = extra.variante ?? process.env.APP_VARIANT ?? 'menage';
  return variante === 'collecteur' || variante === 'unique' ? variante : 'menage';
}

/** Session ouverte, miroir local de ReponseAuthDTO. */
export type SessionLocale = {
  jeton: string;
  rafraichissement: string;
  role: ReponseAuthDTO['role'];
  utilisateurId: string;
  telephone: string;
  nom: string;
};

interface EtatSession {
  session: SessionLocale | null;
  ouvrirSession: (session: SessionLocale) => void;
  fermerSession: () => void;
  remplacerJetons: (jeton: string, rafraichissement: string) => void;
}

export const useMagasinSession = create<EtatSession>((set) => ({
  session: null,
  ouvrirSession: (session) => set({ session }),
  fermerSession: () => set({ session: null }),
  remplacerJetons: (jeton, rafraichissement) =>
    set((etat) => (etat.session ? { session: { ...etat.session, jeton, rafraichissement } } : etat)),
}));

interface EtatDisponibilite {
  disponible: boolean;
  definirDisponibilite: (disponible: boolean) => void;
}

/** Miroir local de la disponibilité (valeur optimiste, corrigée à la synchro). */
export const useMagasinDisponibilite = create<EtatDisponibilite>((set) => ({
  disponible: false,
  definirDisponibilite: (disponible) => set({ disponible }),
}));

interface EtatSynchronisation {
  enLigne: boolean | null;
  nombreOperationsEnAttente: number;
  envoiEnCours: boolean;
  messagesArbitrage: string[];
  definirEnLigne: (enLigne: boolean) => void;
  definirNombreOperationsEnAttente: (nombre: number) => void;
  definirEnvoiEnCours: (encours: boolean) => void;
  ajouterMessagesArbitrage: (messages: string[]) => void;
  viderMessagesArbitrage: () => void;
}

/** État affiché par le bandeau de synchronisation de chaque écran. */
export const useMagasinSynchro = create<EtatSynchronisation>((set) => ({
  enLigne: null,
  nombreOperationsEnAttente: 0,
  envoiEnCours: false,
  messagesArbitrage: [],
  definirEnLigne: (enLigne) => set({ enLigne }),
  definirNombreOperationsEnAttente: (nombre) => set({ nombreOperationsEnAttente: nombre }),
  definirEnvoiEnCours: (envoiEnCours) => set({ envoiEnCours }),
  ajouterMessagesArbitrage: (messages) =>
    set((etat) => ({ messagesArbitrage: [...etat.messagesArbitrage, ...messages] })),
  viderMessagesArbitrage: () => set({ messagesArbitrage: [] }),
}));
