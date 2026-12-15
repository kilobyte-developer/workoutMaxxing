/**
 * Jest configuration.
 *
 * The suite targets the parts of the app where correctness is not obvious by
 * inspection: date and sleep arithmetic, calorie estimation, PR detection,
 * plan persistence, report generation and the offline sync engine.
 *
 * It runs in a Node environment rather than under a React Native renderer.
 * Those modules contain no components, and the two native dependencies they do
 * touch — SQLite and the UUID source — are substituted with real
 * implementations (`node:sqlite`, Node's CSPRNG) rather than stubs, so the
 * tests exercise the actual SQL and the actual logic.
 */
module.exports = {
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/tests/setupEnv.ts'],
  roots: ['<rootDir>/tests'],
  testMatch: ['<rootDir>/tests/**/*.test.ts'],
  transform: {
    '^.+\.[jt]sx?$': ['babel-jest', { caller: { platform: 'android' } }],
  },
  moduleNameMapper: {
    '^expo-sqlite$': '<rootDir>/tests/mocks/expo-sqlite.ts',
    '^expo-crypto$': '<rootDir>/tests/mocks/expo-crypto.ts',
    '^expo-constants$': '<rootDir>/tests/mocks/expo-constants.ts',
    '^expo/virtual/env$': '<rootDir>/tests/mocks/expo-virtual-env.ts',
    '^expo-haptics$': '<rootDir>/tests/mocks/expo-haptics.ts',
    '^expo-sensors$': '<rootDir>/tests/mocks/expo-sensors.ts',
    '^react-native-health-connect$': '<rootDir>/tests/mocks/react-native-health-connect.ts',
    '\\.(webp|png|jpe?g)$': '<rootDir>/tests/mocks/image-asset.ts',
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  clearMocks: true,
  restoreMocks: true,
  collectCoverageFrom: [
    'src/utils/**/*.ts',
    'src/database/**/*.ts',
    'src/features/**/*.ts',
    '!src/**/*.tsx',
  ],
};
