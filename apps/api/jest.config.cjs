/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.spec.ts'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }],
  },
  moduleNameMapper: {
    '^@ecocollecte/noyau$': '<rootDir>/../../packages/noyau/src/index.ts',
    '^@ecocollecte/contrats$': '<rootDir>/../../packages/contrats/src/index.ts',
  },
  collectCoverageFrom: ['src/modules/*/domaine/**/*.ts', 'src/modules/*/application/**/*.ts'],
  coverageThreshold: {
    global: { lines: 80, statements: 80 },
  },
};
