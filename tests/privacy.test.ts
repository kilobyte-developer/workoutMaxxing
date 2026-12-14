/**
 * Privacy and AI-response handling.
 *
 * Two kinds of check here:
 *
 * 1. Behavioural — sharing defaults, metric sanitisation, and the validators
 *    that stop a malformed AI response reaching the UI or the database.
 * 2. Static — assertions over the SQL migrations and the app sources, which
 *    catch the class of mistake that behavioural tests cannot: an RLS policy
 *    quietly dropped, a secret added to the client bundle, or a private column
 *    appearing in a public view.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { CommunityPostMetrics, Profile, WorkoutSummary } from '@/types';
import { fakeServer } from './helpers/fakeSupabase';
import { __resetDatabases } from './mocks/expo-sqlite';
import { closeDatabase, getDatabase } from '@/database/sqlite/db';
import { resetColumnCache } from '@/database/sync/records';
import { syncEngine } from '@/database/sync/syncEngine';
import { ensureProfile, getProfile, updateProfile } from '@/database/repositories/profileRepo';
import {
  buildWorkoutPostDraft,
  createPost,
  getOwnPosts,
  sanitiseMetrics,
} from '@/features/community/community';
import { parseNarrative, parsePlanAnalysis } from '@/services/ai';

/**
 * `jest.mock` is hoisted above the imports by babel-plugin-jest-hoist, so it
 * takes effect regardless of where it appears in the file.
 */
jest.mock('@/services/supabase', () => require('./helpers/fakeSupabase'));

const USER_ID = 'test-user';
const ROOT = join(__dirname, '..');

beforeEach(async () => {
  await closeDatabase().catch(() => undefined);
  __resetDatabases();
  resetColumnCache();
  fakeServer.reset();
  syncEngine.setUser(USER_ID);
  syncEngine.setOnline(false);
  await getDatabase();
});

/* ------------------------------------------------------------------ */
/* Sharing defaults                                                    */
/* ------------------------------------------------------------------ */

describe('privacy defaults', () => {
  it('creates every new profile private with all sharing off', async () => {
    const profile = await ensureProfile({
      id: USER_ID,
      email: 'athlete@example.com',
      displayName: 'Test Athlete',
      avatarUrl: null,
    });

    expect(profile.community_visibility).toBe('private');
    expect(profile.share_workouts).toBe(false);
    expect(profile.share_weekly_summary).toBe(false);
    expect(profile.share_body_metrics).toBe(false);
  });

  it('withdraws every sharing switch when the profile goes private again', async () => {
    await ensureProfile({ id: USER_ID, email: null, displayName: 'Tester', avatarUrl: null });

    await updateProfile(USER_ID, {
      community_visibility: 'public',
      share_workouts: true,
      share_weekly_summary: true,
      share_body_metrics: true,
    });
    expect((await getProfile(USER_ID))?.share_body_metrics).toBe(true);

    await updateProfile(USER_ID, { community_visibility: 'private' });

    const reverted = await getProfile(USER_ID);
    expect(reverted?.community_visibility).toBe('private');
    expect(reverted?.share_workouts).toBe(false);
    expect(reverted?.share_weekly_summary).toBe(false);
    expect(reverted?.share_body_metrics).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* Metric sanitisation                                                 */
/* ------------------------------------------------------------------ */

describe('body measurements are never shared by accident', () => {
  const metrics: CommunityPostMetrics = {
    sets: 18,
    volumeKg: 7400,
    durationMinutes: 62,
    prs: 1,
    weightKg: 82.4,
    bodyFatPercentage: 16.8,
  };

  const profileWith = (overrides: Partial<Profile>): Profile =>
    ({
      id: USER_ID,
      display_name: 'Tester',
      email: 'athlete@example.com',
      avatar_url: null,
      timezone: 'UTC',
      weight_unit: 'kg',
      community_visibility: 'public',
      share_workouts: true,
      share_weekly_summary: false,
      share_body_metrics: false,
      reminder_weekday: 1,
      reminder_hour: 19,
      reminder_minute: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      sync_state: 'synced',
      deleted_at: null,
      ...overrides,
    }) as Profile;

  it('strips weight and body fat from a public profile that has not opted in', () => {
    const safe = sanitiseMetrics(metrics, profileWith({ share_body_metrics: false }));
    expect(safe?.weightKg).toBeUndefined();
    expect(safe?.bodyFatPercentage).toBeUndefined();
    // Training metrics survive.
    expect(safe?.sets).toBe(18);
    expect(safe?.volumeKg).toBe(7400);
  });

  it('keeps them only with the explicit separate opt-in', () => {
    const safe = sanitiseMetrics(metrics, profileWith({ share_body_metrics: true }));
    expect(safe?.weightKg).toBe(82.4);
    expect(safe?.bodyFatPercentage).toBe(16.8);
  });

  it('strips them when there is no profile at all', () => {
    const safe = sanitiseMetrics(metrics, null);
    expect(safe?.weightKg).toBeUndefined();
    expect(safe?.bodyFatPercentage).toBeUndefined();
  });

  it('sanitises again at write time, so an upstream slip still cannot leak', async () => {
    await ensureProfile({ id: USER_ID, email: null, displayName: 'Tester', avatarUrl: null });
    const profile = profileWith({ share_body_metrics: false });

    await createPost(
      { userId: USER_ID, postType: 'workout', content: 'Session done.', metrics },
      profile,
    );

    const stored = await getOwnPosts(USER_ID);
    expect(stored).toHaveLength(1);
    const parsed = JSON.parse(stored[0]!.metrics_json ?? '{}');
    expect(parsed.weightKg).toBeUndefined();
    expect(parsed.bodyFatPercentage).toBeUndefined();
    expect(parsed.sets).toBe(18);
  });

  it('never puts an email address into a post', async () => {
    await ensureProfile({
      id: USER_ID,
      email: 'athlete@example.com',
      displayName: 'Tester',
      avatarUrl: null,
    });

    const summary: WorkoutSummary = {
      session: {
        id: 'session-1',
        user_id: USER_ID,
        workout_date: '2026-12-07',
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
        completion_status: 'completed',
        plan_day_id: null,
        notes: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        sync_state: 'pending',
        deleted_at: null,
      },
      totals: {
        exerciseCount: 4,
        setCount: 16,
        totalReps: 140,
        volumeKg: 7400,
        strengthCalories: 180,
        totalRestSeconds: 1200,
        durationSeconds: 3600,
        prCount: 1,
      },
      prs: [],
      cardio: null,
      sleepMinutes: 420,
      exercises: [],
    };

    const profile = (await getProfile(USER_ID))!;
    const draft = buildWorkoutPostDraft(summary, profile);

    expect(draft.content).not.toContain('athlete@example.com');
    expect(JSON.stringify(draft.metrics)).not.toContain('athlete@example.com');
    // Sleep is private and must not appear in a shared post.
    expect(JSON.stringify(draft.metrics)).not.toContain('sleep');
    expect(draft.content.toLowerCase()).not.toContain('sleep');
  });
});

/* ------------------------------------------------------------------ */
/* AI response validation                                              */
/* ------------------------------------------------------------------ */

describe('AI responses are validated before use', () => {
  it('rejects a non-object response', () => {
    expect(parsePlanAnalysis(null)).toBeNull();
    expect(parsePlanAnalysis('a string')).toBeNull();
    expect(parsePlanAnalysis([])).toBeNull();
    expect(parseNarrative(undefined)).toBeNull();
  });

  it('rejects a response with no summary', () => {
    expect(parsePlanAnalysis({ suggestions: [] })).toBeNull();
    expect(parsePlanAnalysis({ summary: '   ', suggestions: [] })).toBeNull();
  });

  it('accepts a valid analysis with no suggestions', () => {
    const parsed = parsePlanAnalysis({ summary: 'Looks balanced.', suggestions: [] });
    expect(parsed?.summary).toBe('Looks balanced.');
    expect(parsed?.suggestions).toEqual([]);
  });

  it('drops suggestions missing what, why or evidence', () => {
    const parsed = parsePlanAnalysis({
      summary: 'Mixed.',
      suggestions: [
        { id: 'a', action: 'remove_exercise', what: 'Drop it', why: 'Too much', evidence: '22 sets' },
        { id: 'b', action: 'remove_exercise', what: 'Drop it', why: 'Too much' },
        { id: 'c', action: 'remove_exercise', what: 'Drop it', evidence: '22 sets' },
        { id: 'd', action: 'not_a_real_action', what: 'x', why: 'y', evidence: 'z' },
        'nonsense',
      ],
    });

    expect(parsed?.suggestions).toHaveLength(1);
    expect(parsed?.suggestions[0]?.id).toBe('a');
  });

  it('normalises optional fields instead of trusting them', () => {
    const parsed = parsePlanAnalysis({
      summary: 'Fine.',
      undertrained: ['back', 'not-a-group', 42],
      overloaded: 'chest',
      suggestions: [
        {
          action: 'reduce_volume',
          what: 'Fewer sets',
          why: 'High weekly load',
          evidence: '130 sets',
          targetDate: '07-12-2026',
          suggestedSets: -3,
          severity: 'catastrophic',
        },
      ],
    });

    expect(parsed?.undertrained).toEqual(['back']);
    expect(parsed?.overloaded).toEqual([]);

    const suggestion = parsed!.suggestions[0]!;
    expect(suggestion.id).toBe('suggestion-0');
    expect(suggestion.targetDate).toBeNull();
    expect(suggestion.suggestedSets).toBeNull();
    expect(suggestion.severity).toBe('suggested');
  });

  it('validates narrative reports the same way', () => {
    const parsed = parseNarrative({
      summary: 'A light week.',
      observations: [
        { title: 'Low volume', detail: 'Three sets total.', evidence: 'chest: 3 sets' },
        { title: 'Missing detail' },
        'nonsense',
      ],
      nextPeriodSuggestions: ['Add a session.', 42, ''],
    });

    expect(parsed?.observations).toHaveLength(1);
    expect(parsed?.nextPeriodSuggestions).toEqual(['Add a session.']);
  });

  it('fills a missing evidence string rather than showing an empty field', () => {
    const parsed = parseNarrative({
      summary: 'Ok.',
      observations: [{ title: 'Something', detail: 'Happened.' }],
      nextPeriodSuggestions: [],
    });
    expect(parsed?.observations[0]?.evidence).toBe('Not stated');
  });
});

/* ------------------------------------------------------------------ */
/* Static checks over the repository                                   */
/* ------------------------------------------------------------------ */

function readMigrations(): string {
  const dir = join(ROOT, 'supabase/migrations');
  return readdirSync(dir)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => readFileSync(join(dir, name), 'utf8'))
    .join('\n');
}

function readSourceFiles(dir: string, extensions: string[]): { path: string; body: string }[] {
  const results: { path: string; body: string }[] = [];
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (extensions.some((extension) => entry.name.endsWith(extension))) {
        results.push({ path: full, body: readFileSync(full, 'utf8') });
      }
    }
  };
  walk(dir);
  return results;
}

describe('database security, as written in the migrations', () => {
  const sql = readMigrations();

  const PRIVATE_TABLES = [
    'profiles',
    'weekly_checkins',
    'sleep_logs',
    'custom_exercises',
    'workout_plans',
    'plan_days',
    'planned_exercises',
    'workout_sessions',
    'workout_exercises',
    'workout_sets',
    'personal_records',
    'cardio_sessions',
    'cardio_segments',
    'ai_recommendations',
    'community_posts',
    'community_comments',
    'community_likes',
  ];

  it('enables row level security on every user table', () => {
    for (const table of PRIVATE_TABLES) {
      expect(sql).toMatch(new RegExp(`alter table public\\.${table}\\s+enable row level security`));
    }
  });

  it('scopes private fitness tables to the owner', () => {
    for (const table of [
      'weekly_checkins',
      'sleep_logs',
      'workout_sets',
      'personal_records',
      'cardio_segments',
      'ai_recommendations',
    ]) {
      expect(sql).toMatch(
        new RegExp(`create policy \\w+ on public\\.${table}[\\s\\S]{0,160}auth\\.uid\\(\\) = user_id`),
      );
    }
  });

  it('has no policy exposing another user s profile row', () => {
    // Cross-user name/avatar access goes through community_profiles instead,
    // because profiles holds the email address.
    const profilePolicies = sql.match(/create policy \w+ on public\.profiles[\s\S]*?;/g) ?? [];
    expect(profilePolicies.length).toBeGreaterThan(0);
    for (const policy of profilePolicies) {
      expect(policy).toContain('auth.uid() = id');
    }
  });

  it('keeps email out of every community projection', () => {
    // Compare executable SQL only: `--` comments and `comment on ... is '...'`
    // statements discuss email deliberately and must not trip the check.
    const executable = sql
      .replace(/--[^\n]*/g, '')
      .replace(/comment on [\s\S]*?';/g, '');

    const start = executable.indexOf('create or replace view public.community_feed');
    const end = executable.indexOf('revoke all on public.community_feed');
    const viewBlock = executable.slice(start, end);

    expect(viewBlock).toContain('display_name');
    expect(viewBlock).toContain('avatar_url');
    expect(viewBlock).not.toMatch(/\bemail\b/);

    // And no other private column has crept into a projection.
    for (const column of [
      'weight_kg',
      'body_fat_percentage',
      'duration_minutes',
      'sleep_started_at',
      'share_body_metrics',
    ]) {
      expect(viewBlock).not.toContain(column);
    }
  });

  it('filters community projections to profiles that opted in', () => {
    expect(sql).toMatch(/community_visibility = 'public'/);
    const feed = sql.slice(
      sql.indexOf('create or replace view public.community_feed'),
      sql.indexOf('comment on view public.community_feed'),
    );
    expect(feed).toContain("pr.community_visibility = 'public'");
    expect(feed).toContain('p.deleted_at is null');
  });

  it('never grants the community views to anonymous visitors', () => {
    expect(sql).toContain('revoke all on public.community_feed from anon, authenticated');
    expect(sql).toContain('grant select on public.community_feed to authenticated');
    expect(sql).not.toMatch(/grant select on public\.community_\w+ to anon/);
  });

  it('protects workout logs from being rewritten by a later sync', () => {
    expect(sql).toContain('protect_immutable_log');
    expect(sql).toContain('trg_workout_sets_immutable');
    expect(sql).toContain('trg_personal_records_immutable');
  });

  it('resolves editable records by last-write-wins', () => {
    expect(sql).toContain('reject_stale_update');
    expect(sql).toContain('new.updated_at < old.updated_at');
  });

  it('indexes the columns the app actually queries on', () => {
    for (const index of [
      'idx_sets_exercise_history',
      'idx_sets_user_date',
      'idx_sessions_user_date',
      'idx_prs_user_exercise',
      'idx_checkins_user_week',
      'idx_sleep_user_date',
    ]) {
      expect(sql).toContain(index);
    }
  });

  it('prevents duplicate records and likes with unique constraints', () => {
    expect(sql).toContain('uq_prs_source');
    expect(sql).toContain('uq_likes_post_user');
    expect(sql).toContain('uq_checkins_user_week');
    expect(sql).toContain('uq_sleep_user_date');
  });
});

describe('no secret can be extracted from the mobile bundle', () => {
  const appSources = readSourceFiles(join(ROOT, 'src'), ['.ts', '.tsx']).concat(
    readSourceFiles(join(ROOT, 'app'), ['.ts', '.tsx']),
  );

  it('never reads a Gemini key in app code', () => {
    for (const file of appSources) {
      expect(file.body).not.toMatch(/GEMINI_API_KEY/);
      expect(file.body).not.toMatch(/generativelanguage\.googleapis\.com/);
    }
  });

  it('never reads a service-role key in app code', () => {
    for (const file of appSources) {
      expect(file.body).not.toMatch(/SERVICE_ROLE/i);
    }
  });

  it('exposes only known-public values through EXPO_PUBLIC_', () => {
    const referenced = new Set<string>();
    for (const file of appSources) {
      for (const match of file.body.matchAll(/EXPO_PUBLIC_[A-Z0-9_]+/g)) {
        referenced.add(match[0]);
      }
    }
    expect([...referenced].sort()).toEqual([
      'EXPO_PUBLIC_SUPABASE_ANON_KEY',
      'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
      'EXPO_PUBLIC_SUPABASE_URL',
      // Dev-only test-access account (see ENABLE_TEST_ACCESS in config.ts).
      // Not a secret: it is a fixed, non-production login the button only
      // renders behind __DEV__, so it never reaches a release bundle.
      'EXPO_PUBLIC_TEST_USER_EMAIL',
      'EXPO_PUBLIC_TEST_USER_PASSWORD',
    ]);
  });

  it('documents the Gemini secret as server-side only', () => {
    const envExample = readFileSync(join(ROOT, '.env.example'), 'utf8');
    expect(envExample).toContain('GEMINI_API_KEY');
    expect(envExample).toMatch(/DO NOT put these in this file/i);
    expect(envExample).toMatch(/supabase secrets set GEMINI_API_KEY/);
    // The variable must not be defined as a settable value in the app env.
    expect(envExample).not.toMatch(/^GEMINI_API_KEY=/m);
    expect(envExample).not.toMatch(/EXPO_PUBLIC_GEMINI/);
  });

  it('keeps .env out of version control', () => {
    const gitignore = readFileSync(join(ROOT, '.gitignore'), 'utf8');
    expect(gitignore).toMatch(/^\.env$/m);
  });
});

describe('edge functions derive identity from the token', () => {
  const functions = readSourceFiles(join(ROOT, 'supabase/functions'), ['.ts']);

  it('authenticates every handler', () => {
    const handlers = functions.filter((file) => file.path.endsWith('index.ts'));
    expect(handlers.length).toBe(4);
    for (const handler of handlers) {
      expect(handler.body).toContain('await authenticate(request)');
      expect(handler.body).toMatch(/if \(!auth\.ok\) return failure/);
    }
  });

  it('never takes a user id from the request body', () => {
    for (const handler of functions.filter((file) => file.path.endsWith('index.ts'))) {
      expect(handler.body).not.toMatch(/body[?.\s]*\.?userId/);
      expect(handler.body).not.toMatch(/body\.user_id/);
    }
  });

  it('uses a user-scoped client rather than the service role', () => {
    const auth = functions.find((file) => file.path.endsWith('auth.ts'))!;
    expect(auth.body).toContain('SUPABASE_PUBLISHABLE_KEY');
    expect(auth.body).toContain("Authorization: authHeader");
    expect(auth.body).not.toMatch(/SERVICE_ROLE/);
  });

  it('requires a verified JWT at the gateway as well', () => {
    const config = readFileSync(join(ROOT, 'supabase/config.toml'), 'utf8');
    for (const name of [
      'analyze-workout-plan',
      'review-plan-day',
      'generate-weekly-report',
      'analyze-date-range',
    ]) {
      expect(config).toContain(`[functions.${name}]`);
    }
    expect(config.match(/verify_jwt = true/g)).toHaveLength(4);
  });
});
