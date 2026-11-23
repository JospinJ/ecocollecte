/*
 * Préparation des tests de la console.
 * La console s'exécute en navigateur ; pour les tests en environnement
 * « node », un stockage local en mémoire suffit — aucune dépendance jsdom.
 */
if (typeof (globalThis as { localStorage?: Storage }).localStorage === 'undefined') {
  const memoire = new Map<string, string>();
  (globalThis as { localStorage?: Storage }).localStorage = {
    getItem: (cle: string) => memoire.get(cle) ?? null,
    setItem: (cle: string, valeur: string) => {
      memoire.set(cle, String(valeur));
    },
    removeItem: (cle: string) => {
      memoire.delete(cle);
    },
    clear: () => {
      memoire.clear();
    },
    key: (index: number) => Array.from(memoire.keys())[index] ?? null,
    get length() {
      return memoire.size;
    },
  } as Storage;
}
