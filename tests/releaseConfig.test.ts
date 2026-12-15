/**
 * A release APK must carry the Supabase configuration.
 *
 * Expo inlines `EXPO_PUBLIC_*` values into a production bundle only where the
 * source reads them as a static member expression. The dev server, by
 * contrast, injects every such variable into `process.env` at runtime, so a
 * dynamic read (`process.env[name]`) works in development and comes back
 * empty in every release build. That exact bug once shipped: each release APK
 * opened on "Supabase is not configured".
 *
 * These tests run `src/constants/config.ts` through the same Babel preset and
 * production caller Metro uses for a release bundle, and check what comes out.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..');
const CONFIG_PATH = join(ROOT, 'src/constants/config.ts');

const URL_VALUE = 'https://release-check.supabase.co';
const KEY_VALUE = 'sb_publishable_release_check_000000000000';
const TEST_EMAIL_VALUE = 'leak-check@example.invalid';
const TEST_PASSWORD_VALUE = 'leak-check-password-0000';

/**
 * The two passes Metro's transform worker runs after Babel in a release
 * build: replace the global `__DEV__` with `false`, then fold constants.
 * Dead dev-only branches disappear here, not in the Babel preset.
 */
function metroReleasePasses(code: string): string {
  const babel = require('@babel/core') as typeof import('@babel/core');
  const plugins = require('metro-transform-plugins') as {
    inlinePlugin: unknown;
    constantFoldingPlugin: unknown;
  };
  const inlined = babel.transformSync(code, {
    babelrc: false,
    configFile: false,
    plugins: [
      [plugins.inlinePlugin, { dev: false, inlinePlatform: true, isWrapped: false, platform: 'android' }],
    ] as never,
  });
  const folded = babel.transformSync(inlined?.code ?? '', {
    babelrc: false,
    configFile: false,
    plugins: [plugins.constantFoldingPlugin] as never,
  });
  return folded?.code ?? '';
}

/** Transform the config module as Metro does for a release bundle. */
function transformForRelease(): string {
  const babel = require('@babel/core') as typeof import('@babel/core');
  const saved = { ...process.env };
  try {
    process.env.EXPO_PUBLIC_SUPABASE_URL = URL_VALUE;
    process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = KEY_VALUE;
    process.env.EXPO_PUBLIC_TEST_USER_EMAIL = TEST_EMAIL_VALUE;
    process.env.EXPO_PUBLIC_TEST_USER_PASSWORD = TEST_PASSWORD_VALUE;
    const result = babel.transformSync(readFileSync(CONFIG_PATH, 'utf8'), {
      filename: CONFIG_PATH,
      babelrc: false,
      configFile: false,
      presets: [['babel-preset-expo', { jsxRuntime: 'automatic' }]],
      caller: {
        name: 'metro',
        bundler: 'metro',
        platform: 'android',
        isDev: false,
        isServer: false,
        isNodeModule: false,
      } as never,
    });
    return metroReleasePasses(result?.code ?? '');
  } finally {
    for (const key of Object.keys(process.env)) {
      if (!(key in saved)) delete process.env[key];
    }
    Object.assign(process.env, saved);
  }
}

describe('a release bundle carries the Supabase configuration', () => {
  const code = transformForRelease();

  it('inlines the project URL', () => {
    expect(code).toContain(JSON.stringify(URL_VALUE));
  });

  it('inlines the publishable key', () => {
    expect(code).toContain(JSON.stringify(KEY_VALUE));
  });

  it('leaves no static process.env read of a Supabase value un-inlined', () => {
    expect(code).not.toMatch(/process\.env\.EXPO_PUBLIC_SUPABASE/);
  });
});

describe('a release bundle never carries the dev test-account override', () => {
  const code = transformForRelease();

  it('does not inline the test user email or password from .env', () => {
    expect(code).not.toContain(TEST_EMAIL_VALUE);
    expect(code).not.toContain(TEST_PASSWORD_VALUE);
  });

  it('does not ship the built-in test account credentials either', () => {
    const sources = readFileSync(CONFIG_PATH, 'utf8');
    const defaults = [...sources.matchAll(/\?\? '([^']+)'\)/g)].map((match) => match[1]!);
    // Guard the guard: the defaults must still exist in source to be checked.
    expect(defaults).toEqual(
      expect.arrayContaining([expect.stringContaining('@'), expect.stringMatching(/.{12,}/)]),
    );
    for (const value of defaults) expect(code).not.toContain(value);
  });

  it('reads the test credentials only through the dynamic dev-only lookup', () => {
    const sources = readFileSync(CONFIG_PATH, 'utf8');
    expect(sources).not.toMatch(/process\.env\.EXPO_PUBLIC_TEST_USER/);
  });
});
