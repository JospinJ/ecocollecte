/**
 * Générateur d'identifiants techniques, portable serveur et mobile
 * (aucune dépendance à node:crypto : repli déterministe si l'environnement
 * n'expose pas crypto.randomUUID).
 */
export function nouvelIdentifiant(prefixe: string): string {
  return `${prefixe}_${genererUuid()}`;
}

function genererUuid(): string {
  const crypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof crypto?.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const modele = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx';
  return modele.replace(/[xy]/g, (c) => {
    const aleatoire = (Math.random() * 16) | 0;
    const valeur = c === 'x' ? aleatoire : (aleatoire & 0x3) | 0x8;
    return valeur.toString(16);
  });
}
