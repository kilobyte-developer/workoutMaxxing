/**
 * `expo/virtual/env` stand-in.
 *
 * Outside a production bundle, babel-preset-expo rewrites every static
 * `process.env.EXPO_PUBLIC_*` read into `env.EXPO_PUBLIC_*` imported from
 * `expo/virtual/env`. The real module is one line of ESM inside node_modules,
 * which Jest does not transform, so this is the same line where Jest will
 * compile it. Values come from `tests/setupEnv.ts`.
 */

export const env = process.env;
