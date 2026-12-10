/**
 * ESLint flat config.
 *
 * Starts from Expo's recommended rules and adds the handful this project cares
 * about beyond them: no stray `console.log` in a screen, strict equality, and
 * unused symbols flagged (with the usual `_` escape hatch).
 *
 * Three rules are turned off in specific places, each for a concrete reason
 * rather than to make a number go down — see the comments on each block.
 */

const expoConfig = require('eslint-config-expo/flat');

module.exports = [
  ...expoConfig,
  {
    // Pinned rather than auto-detected: eslint-plugin-react's version probe
    // uses an ESLint 9 context API that ESLint 10 removed, and crashes. With
    // an explicit version the probe never runs.
    settings: { react: { version: '19.3.0' } },
  },
  {
    ignores: [
      'node_modules/**',
      '.expo/**',
      'dist/**',
      'android/**',
      'ios/**',
      'coverage/**',
      // Deno runtime with its own module resolution; checked by
      // `supabase functions serve` and `deno check`, not by this config.
      'supabase/functions/**',
      'assets/**',
    ],
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      // `console.error` is kept for genuine failures that need a trace.
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'prefer-const': 'error',
      'no-var': 'error',

      // `import/namespace` cannot follow a transitive `export *` chain, so it
      // reports real exports as missing — `Notifications.AndroidImportance`
      // for one, which `expo-notifications` re-exports from
      // `NotificationChannelManager.types`. TypeScript resolves these
      // correctly and `npm run typecheck` is the check that matters here.
      'import/namespace': 'off',
    },
  },
  {
    // React Native Reanimated's whole API is assigning to `sharedValue.value`,
    // including from event handlers. The React Compiler's immutability rule
    // treats that as mutating a value passed to a hook. The pattern is correct
    // and documented by Reanimated, so the rule is disabled where shared
    // values are used rather than the code being contorted around it.
    files: [
      'src/components/**/*.tsx',
      'src/providers/ToastProvider.tsx',
      'src/hooks/**/*.ts',
    ],
    rules: { 'react-hooks/immutability': 'off' },
  },
  {
    // Fetch-on-mount genuinely requires an effect that sets state. This is the
    // one hook that owns that pattern, so the rest of the app does not have to.
    files: ['src/hooks/useAsyncData.ts'],
    rules: { 'react-hooks/set-state-in-effect': 'off' },
  },
  {
    // Node tooling: `Buffer`, `process` and friends are globals here, and
    // printing progress to stdout is the point.
    files: ['scripts/**/*.mjs', 'jest.config.js', 'eslint.config.js', 'babel.config.js'],
    languageOptions: {
      globals: {
        Buffer: 'readonly',
        process: 'readonly',
        console: 'readonly',
        __dirname: 'readonly',
        module: 'writable',
        require: 'readonly',
      },
    },
    rules: { 'no-console': 'off' },
  },
  {
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
      'no-console': 'off',
    },
  },
];
