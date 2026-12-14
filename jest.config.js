module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/test'],
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    // NestJS 12 ships ESM only: compile it to CommonJS for Jest (as pb-api does)
    'node_modules/.+\\.js$': '<rootDir>/test/support/esm-to-cjs.transformer.js',
    '^.+\\.ts$': ['ts-jest', { diagnostics: false }],
  },
  // pnpm keeps packages under node_modules/.pnpm/<name>@<version>/node_modules/<name>: let @nestjs through
  transformIgnorePatterns: ['/node_modules/(?!\\.pnpm/@nestjs\\+|@nestjs/)'],
  testTimeout: 30000,
  setupFiles: ['<rootDir>/test/support/env.ts'],
  globalSetup: '<rootDir>/test/support/global-setup.ts',
  // npm run test:cov. Entry points and module wiring are left out: they are exercised
  // by the image boot test in CI, not by Jest.
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.spec.ts',
    '!src/main.ts',
    '!src/worker.ts',
    '!src/telemetry/start-*.ts',
    '!src/**/*.module.ts',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text-summary', 'lcov', 'json-summary'],
  // Floor just under the level measured on 2026-12-14 (92.9 / 80.0 / 92.7 / 95.0). Raise it as coverage
  // grows; never lower it to make a change pass.
  coverageThreshold: {
    global: { statements: 92, branches: 79, functions: 92, lines: 94 },
  },
};
