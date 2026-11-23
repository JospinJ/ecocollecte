/**
 * Base ESLint (configuration à plat) partagée par tout le monorepo EcoCollecte.
 *
 * Usage, dans le eslint.config.js de chaque espace de travail :
 *   const base = require('@ecocollecte/config/eslint.base.js');
 *   module.exports = [...base, { rules: { ... } }];
 *
 * Dépendances attendues côté consommateur : eslint, @eslint/js, typescript-eslint.
 */
const js = require('@eslint/js');
const tseslint = require('typescript-eslint');

module.exports = tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/android/**',
      '**/ios/**',
      '**/.next/**',
      '**/.expo/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
);
