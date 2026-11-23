/** @type {import('jest').Config} */
/*
 * Tests unitaires de la console : logique pure (client API, formatage),
 * sans base ni réseau. Environnement « node » — aucune dépendance à jsdom.
 */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.spec.ts'],
  setupFiles: ['<rootDir>/jest.setup.ts'],
  transform: {
    '^.+\\.tsx?$': [
      'ts-jest',
      {
        /* Survol minimal pour Jest : CommonJS côté Node, JSX fonctionnel. */
        tsconfig: {
          module: 'commonjs',
          moduleResolution: 'node',
          jsx: 'react-jsx',
          esModuleInterop: true,
        },
      },
    ],
  },
  moduleNameMapper: {
    /* Les contrats partagés sont consommés depuis leur source TypeScript. */
    '^@ecocollecte/contrats$': '<rootDir>/../../packages/contrats/src/index.ts',
  },
};
