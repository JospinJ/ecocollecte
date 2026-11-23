/** Configuration Jest — tests PURS (environnement node), sans dépendance Expo.
 *  Les modules testés (logique d'outbox et de synchronisation) sont volontairement
 *  libres de tout import Expo ; les paquets partagés sont résolus par chemin. */
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/**/*.spec.ts'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }],
  },
  moduleNameMapper: {
    '^@ecocollecte/noyau$': '<rootDir>/../../packages/noyau/src/index.ts',
    '^@ecocollecte/noyau/(.*)$': '<rootDir>/../../packages/noyau/src/$1',
    '^@ecocollecte/contrats$': '<rootDir>/../../packages/contrats/src/index.ts',
    '^@ecocollecte/contrats/(.*)$': '<rootDir>/../../packages/contrats/src/$1',
  },
  collectCoverageFrom: ['src/**/*.ts', '!src/i18n/**'],
};
