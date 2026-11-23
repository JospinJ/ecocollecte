/* ---------------------------------------------------------------------------
 * Configuration Metro — préréglage Expo (monorepo pnpm géré nativement),
 * complété pour Expo web : le SDK natif MapLibre est remplacé par un
 * substitut (la carte web passe par Carte.web.tsx / maplibre-gl).
 * ------------------------------------------------------------------------- */
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// La console (Next.js) utilise React 19 : en arbre hoisté, les paquets de la
// racine trouveraient ce react-dom-là. On impose la copie du mobile (React 18).
const UNE_SEULE_COPIE = /^(react|react-dom)(\/.*)?$/;

const resoudreParDefaut = config.resolver.resolveRequest;
config.resolver.resolveRequest = (contexte, nomModule, plateforme) => {
  if (plateforme === 'web' && nomModule === '@maplibre/maplibre-react-native') {
    return { type: 'sourceFile', filePath: path.join(__dirname, 'src/web/maplibre-natif.web.ts') };
  }
  const resoudre = resoudreParDefaut ?? contexte.resolveRequest;
  if (UNE_SEULE_COPIE.test(nomModule)) {
    return resoudre(
      { ...contexte, originModulePath: path.join(__dirname, 'package.json') },
      nomModule,
      plateforme,
    );
  }
  return resoudre(contexte, nomModule, plateforme);
};

module.exports = config;
