/*
 * Tests unitaires de la couche client de la console : interpolation d'URL et
 * gestion des erreurs. Logique pure uniquement — aucun réseau, aucun DOM.
 */

import {
  ErreurConsole,
  construireUrl,
  extraireDonnees,
  traduireCorpsErreur,
} from './client-api';

describe('construireUrl — interpolation des URL', () => {
  test('assemble la base et le chemin sans doublon de barre oblique', () => {
    expect(construireUrl('http://localhost:3000/api/v1/', '/exploitation/demandes')).toBe(
      'http://localhost:3000/api/v1/exploitation/demandes',
    );
    expect(construireUrl('http://localhost:3000/api/v1', 'exploitation/demandes')).toBe(
      'http://localhost:3000/api/v1/exploitation/demandes',
    );
  });

  test('encode les paramètres de requête', () => {
    const url = construireUrl('http://hote/api/v1', '/admin/journaux', {
      action: 'COMPTE_CREATION',
      page: 2,
    });
    expect(url).toBe('http://hote/api/v1/admin/journaux?action=COMPTE_CREATION&page=2');
  });

  test('encode les caractères réservés des valeurs', () => {
    const url = construireUrl('http://hote/api/v1', '/quartiers', {
      nom: 'Biyem-Assi & Mendong',
    });
    expect(url).toBe('http://hote/api/v1/quartiers?nom=Biyem-Assi%20%26%20Mendong');
  });

  test('ignore les paramètres vides, nuls ou indéfinis', () => {
    const url = construireUrl('http://hote/api/v1', '/exploitation/demandes', {
      statut: undefined,
      quartier: null,
      recherche: '',
      page: 3,
    });
    expect(url).toBe('http://hote/api/v1/exploitation/demandes?page=3');
  });

  test('retourne la base seule pour un chemin racine et sans paramètres', () => {
    expect(construireUrl('http://hote/api/v1', '/')).toBe('http://hote/api/v1');
    expect(construireUrl('http://hote/api/v1', '/statut')).toBe('http://hote/api/v1/statut');
  });
});

describe('extraireDonnees — réponses réussies', () => {
  test('extrait le champ donnees du format de réponse de l’API', () => {
    const corps = { donnees: [{ id: 'dem_1' }] };
    expect(extraireDonnees<{ id: string }[]>(corps)).toEqual([{ id: 'dem_1' }]);
  });

  test('rejette un corps sans champ donnees avec une erreur typée', () => {
    expect(() => extraireDonnees({ elements: [] })).toThrow(ErreurConsole);
    expect(() => extraireDonnees(null)).toThrow(/donnees/);
  });
});

describe('traduireCorpsErreur — erreurs de l’API', () => {
  test('traduit une erreur métier au format { code, message, details }', () => {
    const erreur = traduireCorpsErreur(422, {
      code: 'QUARTIER_NON_DESSERVI',
      message: "Ce quartier n'est pas encore desservi.",
      details: { quartierId: 'qua_1' },
    });
    expect(erreur).toBeInstanceOf(ErreurConsole);
    expect(erreur.code).toBe('QUARTIER_NON_DESSERVI');
    expect(erreur.message).toBe("Ce quartier n'est pas encore desservi.");
    expect(erreur.statut).toBe(422);
    expect(erreur.details).toEqual({ quartierId: 'qua_1' });
  });

  test('fournit un message français de repli quand le corps est illisible', () => {
    const erreur = traduireCorpsErreur(500, null);
    expect(erreur.code).toBe('REQUETE_INVALIDE');
    expect(erreur.message).toBe("Erreur interne de l'API.");
    expect(erreur.statut).toBe(500);
  });

  test('signale un statut 401 sans corps avec le code NON_AUTHENTIFIE', () => {
    const erreur = traduireCorpsErreur(401, null);
    expect(erreur.code).toBe('NON_AUTHENTIFIE');
    expect(erreur.statut).toBe(401);
  });

  test('complète un corps malformé avec un code et un message par défaut', () => {
    const erreur = traduireCorpsErreur(422, { code: '', message: '' });
    expect(erreur.code).toBe('REQUETE_INVALIDE');
    expect(erreur.message).toBe('Données transmises invalides.');
  });
});
