import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

/* ---------------------------------------------------------------------------
 * Compression des photos de preuve (section 11 du cahier des charges) :
 * largeur maximale 1280 pixels, qualité 0,6 — AVANT mise en file d'envoi.
 * Le format de sortie est JPEG, adapté aux photos de sacs sur appareil
 * d'entrée de gamme.
 * ------------------------------------------------------------------------- */

/** Largeur maximale d'une photo de preuve, en pixels. */
export const LARGEUR_MAXIMALE_PHOTO = 1280;

/** Qualité JPEG de compression (0,6 = compromis taille/lisibilité). */
export const QUALITE_PHOTO = 0.6;

/** Compresse la photo prise et renvoie l'URI locale du fichier compressé. */
export async function compresserPhoto(uri: string): Promise<string> {
  const resultat = await manipulateAsync(
    uri,
    [{ resize: { width: LARGEUR_MAXIMALE_PHOTO } }],
    { compress: QUALITE_PHOTO, format: SaveFormat.JPEG },
  );
  return resultat.uri;
}
