#!/usr/bin/env node
/**
 * Bundles each Supabase Edge Function into one self-contained file.
 *
 * Why this exists: the modular source under `supabase/functions/_shared/` is
 * what you edit and what the Supabase CLI deploys as-is. But the Supabase
 * **dashboard**'s Edge Function editor deploys a single file with no relative
 * imports across functions — there is no CLI-free way to share a `_shared/`
 * folder between functions through the web UI. Rather than ask dashboard-only
 * users to hand-duplicate the shared modules into each function three times,
 * this script inlines everything a function needs into one file.
 *
 * Output goes to `supabase/functions/<name>/dashboard-bundle.ts`, which is
 * never imported by anything and is not what the CLI deploys — it exists
 * purely to be pasted into the dashboard editor. Re-run after editing any
 * `_shared/` module or any function's `index.ts`:
 *
 *     npm run functions:bundle
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const functionsDir = resolve(root, 'supabase/functions');

const FUNCTIONS = [
  'analyze-workout-plan',
  'review-plan-day',
  'generate-weekly-report',
  'analyze-date-range',
];

/** Resolve a relative import spec from `./foo.ts` or `../_shared/foo.ts` to a path. */
function resolveImport(fromFile, spec) {
  return resolve(dirname(fromFile), spec);
}

// specifier -> { default: string|null, namespace: string|null, named: Map<bindingText, isType> }
const npmImports = new Map();
const inlined = new Map(); // resolved path -> processed body
const order = [];

function stripLocalImportsAndCollectNpm(file, source) {
  const lines = source.split('\n');
  const kept = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const singleLine = line.match(/^import .+ from ['"](.+)['"];\s*$/);
    const multiLineStart = line.match(/^import \{\s*$/);

    if (singleLine) {
      const spec = singleLine[1];
      if (spec.startsWith('.')) {
        i += 1;
        continue; // local import — the module it points to gets inlined instead.
      }
      recordNpmImport(line, spec);
      i += 1;
      continue;
    }

    if (multiLineStart) {
      // Multi-line `import {\n  a,\n  b,\n} from 'spec';`
      let j = i + 1;
      const block = [line];
      while (j < lines.length && !/^\} from ['"](.+)['"];\s*$/.test(lines[j])) {
        block.push(lines[j]);
        j += 1;
      }
      block.push(lines[j]);
      const closing = lines[j].match(/^\} from ['"](.+)['"];\s*$/);
      const spec = closing[1];
      const fullImport = block.join('\n');
      if (spec.startsWith('.')) {
        i = j + 1;
        continue;
      }
      recordNpmImport(fullImport, spec);
      i = j + 1;
      continue;
    }

    kept.push(line);
    i += 1;
  }
  return kept.join('\n');
}

/**
 * Parse one `import ... from 'spec'` statement (single- or multi-line,
 * already joined into one string) into its default/namespace/named parts, and
 * merge those into the running per-specifier record so the same binding
 * imported by several modules (e.g. `SupabaseClient` by both `auth.ts` and
 * `context.ts`) is emitted exactly once.
 */
function recordNpmImport(importStatement, spec) {
  const record = npmImports.get(spec) ?? { default: null, namespace: null, named: new Map() };

  const clause = importStatement
    .replace(/^import\s+(type\s+)?/, '')
    .replace(/\s*from\s*['"].+['"];?\s*$/, '')
    .trim();
  const wholeIsTypeOnly = /^import\s+type\s+/.test(importStatement);

  // Namespace form: `* as Foo`.
  const namespaceMatch = clause.match(/^\*\s+as\s+(\w+)$/);
  if (namespaceMatch) {
    record.namespace = namespaceMatch[1];
    npmImports.set(spec, record);
    return;
  }

  // Pull out the `{ ... }` named block, if any, and whatever precedes it
  // (a default import, e.g. `Foo, { bar }`).
  const namedBlockMatch = clause.match(/\{([\s\S]*)\}/);
  const before = namedBlockMatch ? clause.slice(0, namedBlockMatch.index).replace(/,\s*$/, '').trim() : clause;

  if (before) record.default = before;

  if (namedBlockMatch) {
    const bindings = namedBlockMatch[1]
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    for (const binding of bindings) {
      const isType = wholeIsTypeOnly || /^type\s+/.test(binding);
      const name = binding.replace(/^type\s+/, '');
      // A name imported as a value anywhere wins over a type-only import of
      // the same name, since `type X` and `X` both resolve to one binding.
      const existing = record.named.get(name);
      record.named.set(name, existing === false ? false : isType);
    }
  }

  npmImports.set(spec, record);
}

function renderNpmImport(spec, record) {
  const lines = [];
  if (record.namespace) lines.push(`import * as ${record.namespace} from '${spec}';`);
  if (record.named.size > 0) {
    const bindings = [...record.named.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, isType]) => (isType ? `type ${name}` : name));
    const clause = record.default
      ? `${record.default}, { ${bindings.join(', ')} }`
      : `{ ${bindings.join(', ')} }`;
    lines.push(`import ${clause} from '${spec}';`);
  } else if (record.default && !record.namespace) {
    lines.push(`import ${record.default} from '${spec}';`);
  }
  return lines.join('\n');
}

/** Convert top-level `export` declarations into plain ones (single namespace now). */
function stripExports(source) {
  return source
    .replace(/^export default /gm, '')
    .replace(/^export (async function|function|const|interface|type|class|enum)/gm, '$1');
}

function inlineLocalImports(file, source) {
  const importRe = /^import (?:type )?\{[\s\S]*?\} from ['"](\..+?)['"];?\s*$/gm;
  const singleImportRe = /^import (?:type )?\{[^{}]*\} from ['"](\..+?)['"];?\s*$/gm;
  let match;
  const seen = new Set();
  // Find every local import spec referenced (single or multi-line) via a
  // broader scan, since the two regexes above can both match depending on
  // formatting; dedupe by resolved path.
  const specRe = /from ['"](\.[^'"]+)['"]/g;
  while ((match = specRe.exec(source))) {
    seen.add(match[1]);
  }
  for (const spec of seen) {
    const resolved = resolveImport(file, spec);
    processFile(resolved);
  }
}

function processFile(path) {
  if (inlined.has(path)) return;
  inlined.set(path, null); // mark as in-progress to guard against cycles
  const source = readFileSync(path, 'utf8');
  inlineLocalImports(path, source);
  const withoutImports = stripLocalImportsAndCollectNpm(path, source);
  const withoutExports = stripExports(withoutImports);
  inlined.set(path, withoutExports);
  order.push(path);
}

function bundle(functionName) {
  npmImports.clear();
  inlined.clear();
  order.length = 0;

  const indexPath = resolve(functionsDir, functionName, 'index.ts');
  processFile(indexPath);

  const npmImportLines = [...npmImports.entries()]
    .map(([spec, record]) => renderNpmImport(spec, record))
    .filter(Boolean)
    .join('\n');

  const bodies = order.map((path) => {
    const relative = path.replace(functionsDir + '/', '').replace(functionsDir + '\\', '');
    return `// ---------------------------------------------------------------\n// Inlined from ${relative.split('\\').join('/')}\n// ---------------------------------------------------------------\n${inlined.get(path)}`;
  });

  const header = `/**
 * GENERATED FILE — DO NOT EDIT BY HAND, DO NOT DEPLOY WITH THE CLI.
 *
 * Self-contained bundle of the "${functionName}" Edge Function, produced by
 * \`scripts/bundle-edge-functions.mjs\` from the modular source in
 * \`supabase/functions/_shared/\` and \`supabase/functions/${functionName}/index.ts\`.
 *
 * This file exists only to be pasted into the Supabase dashboard's Edge
 * Function editor (Functions -> Deploy a new function -> paste into index.ts),
 * which deploys a single file with no cross-function shared folder. If you use
 * the Supabase CLI instead, deploy the modular source directly and ignore this
 * file — \`supabase functions deploy\` does not read it.
 *
 * Regenerate after editing any shared module or this function's logic:
 *
 *     npm run functions:bundle
 */

`;

  return header + npmImportLines + '\n\n' + bodies.join('\n\n') + '\n';
}

for (const name of FUNCTIONS) {
  const output = bundle(name);
  const target = resolve(functionsDir, name, 'dashboard-bundle.ts');
  writeFileSync(target, output, 'utf8');
  console.log(`${name.padEnd(28)} -> supabase/functions/${name}/dashboard-bundle.ts (${output.length} bytes)`);
}
