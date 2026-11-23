/** @type {import('next').NextConfig} */
/*
 * Configuration Next.js de la console EcoCollecte.
 * Les adresses sensibles (API, tuiles Geoapify) proviennent UNIQUEMENT des
 * variables d'environnement NEXT_PUBLIC_* — aucune valeur n'est consignée ici.
 */
const configuration = {
  reactStrictMode: true,
  /* Les contrats partagés sont publiés en TypeScript brut : Next les transpile. */
  transpilePackages: ['@ecocollecte/contrats'],
};

module.exports = configuration;
