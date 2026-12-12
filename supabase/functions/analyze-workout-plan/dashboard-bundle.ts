/**
 * GENERATED FILE — DO NOT EDIT BY HAND, DO NOT DEPLOY WITH THE CLI.
 *
 * Self-contained bundle of the "analyze-workout-plan" Edge Function, produced by
 * `scripts/bundle-edge-functions.mjs` from the modular source in
 * `supabase/functions/_shared/` and `supabase/functions/analyze-workout-plan/index.ts`.
 *
 * This file exists only to be pasted into the Supabase dashboard's Edge
 * Function editor (Functions -> Deploy a new function -> paste into index.ts),
 * which deploys a single file with no cross-function shared folder. If you use
 * the Supabase CLI instead, deploy the modular source directly and ignore this
 * file — `supabase functions deploy` does not read it.
 *
 * Regenerate after editing any shared module or this function's logic:
 *
 *     npm run functions:bundle
 */

import { createClient, type SupabaseClient, type User } from 'npm:@supabase/supabase-js@2';

// ---------------------------------------------------------------
// Inlined from _shared/auth.ts
// ---------------------------------------------------------------
/**
 * Request authentication for the Edge Functions.
 *
 * Two rules, both load-bearing:
 *
 * 1. **The user id comes from the verified JWT, never from the request body.**
 *    A client that posts `{ "userId": "<someone else>" }` is ignored — the
 *    body is only ever read for non-authorising input such as a date range.
 *
 * 2. **Database access is user-scoped.** The client is constructed with the
 *    caller's own `Authorization` header and the publishable key, so every
 *    query runs under that user's RLS policies. The service-role key is never
 *    read here and is never sent to the device.
 */


interface AuthContext {
  user: User;
  userId: string;
  /** RLS-scoped client. Can only see this user's rows. */
  db: SupabaseClient;
}

type AuthResult =
  | { ok: true; context: AuthContext }
  | { ok: false; status: number; message: string };

function env(...names: string[]): string | undefined {
  for (const name of names) {
    const value = Deno.env.get(name);
    if (value && value.trim() !== '') return value.trim();
  }
  return undefined;
}

async function authenticate(request: Request): Promise<AuthResult> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return { ok: false, status: 401, message: 'Missing bearer token.' };
  }

  const supabaseUrl = env('SUPABASE_URL');
  // Supabase injects these automatically. Both the new "publishable" name and
  // the legacy "anon" name are accepted so the function works on either.
  const publishableKey = env('SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY');

  if (!supabaseUrl || !publishableKey) {
    return {
      ok: false,
      status: 500,
      message: 'Function is missing its Supabase configuration.',
    };
  }

  const db = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Verifies the token against the auth server. The gateway also enforces
  // `verify_jwt`, but checking here means the function is safe even if that
  // setting is ever changed.
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) {
    return { ok: false, status: 401, message: 'Invalid or expired session.' };
  }

  return { ok: true, context: { user: data.user, userId: data.user.id, db } };
}

function requireEnv(name: string): string | null {
  return env(name) ?? null;
}


// ---------------------------------------------------------------
// Inlined from _shared/exerciseMeta.ts
// ---------------------------------------------------------------
/**
 * GENERATED FILE — DO NOT EDIT BY HAND.
 *
 * Produced from `src/data/exercises.json` by
 * `scripts/generate-edge-exercise-meta.mjs`. Run `npm run exercises:sync`
 * after changing the catalogue.
 *
 * The Edge Functions need to resolve an `exercise_id` to its muscle groups and
 * movement pattern in order to compute per-muscle-group volume and to notice
 * duplicated movement patterns in a plan. Custom exercises are not here; the
 * functions read those from the `custom_exercises` table at request time.
 *
 * Catalogue version: 1
 * Exercises: 45
 */

interface ExerciseMeta {
  name: string;
  primary: string;
  groups: string[];
  category: string;
  equipment: string;
}

const EXERCISE_META: Record<string, ExerciseMeta> = {
  'barbell-bench-press': {
    name: "Barbell Bench Press",
    primary: 'chest',
    groups: ["chest","triceps","shoulders"],
    category: 'horizontal_push',
    equipment: 'barbell',
  },
  'dumbbell-bench-press': {
    name: "Dumbbell Bench Press",
    primary: 'chest',
    groups: ["chest","triceps","shoulders"],
    category: 'horizontal_push',
    equipment: 'dumbbell',
  },
  'incline-dumbbell-press': {
    name: "Incline Dumbbell Press",
    primary: 'chest',
    groups: ["chest","shoulders","triceps"],
    category: 'horizontal_push',
    equipment: 'dumbbell',
  },
  'incline-barbell-bench-press': {
    name: "Incline Barbell Bench Press",
    primary: 'chest',
    groups: ["chest","shoulders","triceps"],
    category: 'horizontal_push',
    equipment: 'barbell',
  },
  'decline-bench-press': {
    name: "Decline Bench Press",
    primary: 'chest',
    groups: ["chest","triceps"],
    category: 'horizontal_push',
    equipment: 'barbell',
  },
  'chest-press-machine': {
    name: "Chest Press Machine",
    primary: 'chest',
    groups: ["chest","triceps"],
    category: 'horizontal_push',
    equipment: 'machine',
  },
  'pec-deck': {
    name: "Pec Deck",
    primary: 'chest',
    groups: ["chest"],
    category: 'isolation',
    equipment: 'machine',
  },
  'cable-chest-fly': {
    name: "Cable Chest Fly",
    primary: 'chest',
    groups: ["chest"],
    category: 'isolation',
    equipment: 'cable',
  },
  'push-ups': {
    name: "Push-ups",
    primary: 'chest',
    groups: ["chest","triceps","core"],
    category: 'horizontal_push',
    equipment: 'bodyweight',
  },
  'lat-pulldown': {
    name: "Lat Pulldown",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'vertical_pull',
    equipment: 'cable',
  },
  'pull-ups': {
    name: "Pull-ups",
    primary: 'back',
    groups: ["back","biceps","core"],
    category: 'vertical_pull',
    equipment: 'bodyweight',
  },
  'assisted-pull-ups': {
    name: "Assisted Pull-ups",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'vertical_pull',
    equipment: 'assisted_machine',
  },
  'seated-cable-row': {
    name: "Seated Cable Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'cable',
  },
  'barbell-bent-over-row': {
    name: "Barbell Bent-over Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'barbell',
  },
  'chest-supported-row': {
    name: "Chest-supported Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'machine',
  },
  'single-arm-dumbbell-row': {
    name: "Single-arm Dumbbell Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'dumbbell',
  },
  'straight-arm-pulldown': {
    name: "Straight-arm Pulldown",
    primary: 'back',
    groups: ["back"],
    category: 'isolation',
    equipment: 'cable',
  },
  'dumbbell-shoulder-press': {
    name: "Dumbbell Shoulder Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps"],
    category: 'vertical_push',
    equipment: 'dumbbell',
  },
  'barbell-overhead-press': {
    name: "Barbell Overhead Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps","core"],
    category: 'vertical_push',
    equipment: 'barbell',
  },
  'lateral-raises': {
    name: "Lateral Raises",
    primary: 'shoulders',
    groups: ["shoulders"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'front-raises': {
    name: "Front Raises",
    primary: 'shoulders',
    groups: ["shoulders"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'rear-delt-fly': {
    name: "Rear Delt Fly",
    primary: 'shoulders',
    groups: ["shoulders","back"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'face-pulls': {
    name: "Face Pulls",
    primary: 'shoulders',
    groups: ["shoulders","back"],
    category: 'isolation',
    equipment: 'cable',
  },
  'dumbbell-bicep-curl': {
    name: "Dumbbell Bicep Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'hammer-curl': {
    name: "Hammer Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'ez-bar-curl': {
    name: "EZ Bar Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'preacher-curl': {
    name: "Preacher Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'cable-bicep-curl': {
    name: "Cable Bicep Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'rope-triceps-pushdown': {
    name: "Rope Triceps Pushdown",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'straight-bar-pushdown': {
    name: "Straight Bar Pushdown",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'overhead-cable-extension': {
    name: "Overhead Cable Triceps Extension",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'skull-crushers': {
    name: "Skull Crushers",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'close-grip-bench-press': {
    name: "Close-grip Bench Press",
    primary: 'triceps',
    groups: ["triceps","chest"],
    category: 'horizontal_push',
    equipment: 'barbell',
  },
  'barbell-squat': {
    name: "Barbell Squat",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'squat',
    equipment: 'barbell',
  },
  'leg-press': {
    name: "Leg Press",
    primary: 'legs',
    groups: ["legs","glutes"],
    category: 'squat',
    equipment: 'machine',
  },
  'romanian-deadlift': {
    name: "Romanian Deadlift",
    primary: 'legs',
    groups: ["legs","glutes","back"],
    category: 'hinge',
    equipment: 'barbell',
  },
  'leg-extension': {
    name: "Leg Extension",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'leg-curl': {
    name: "Leg Curl",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'walking-lunges': {
    name: "Walking Lunges",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'lunge',
    equipment: 'dumbbell',
  },
  'standing-calf-raises': {
    name: "Standing Calf Raises",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'hip-thrust': {
    name: "Hip Thrust",
    primary: 'glutes',
    groups: ["glutes","legs"],
    category: 'hinge',
    equipment: 'barbell',
  },
  'cable-crunch': {
    name: "Cable Crunch",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'cable',
  },
  'hanging-knee-raises': {
    name: "Hanging Knee Raises",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'plank': {
    name: "Plank",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'ab-wheel-rollout': {
    name: "Ab Wheel Rollout",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
};

/** Resolve an exercise id, falling back to a neutral entry for custom ones. */
function metaFor(exerciseId: string, fallbackName?: string | null): ExerciseMeta {
  return (
    EXERCISE_META[exerciseId] ?? {
      name: fallbackName || exerciseId,
      primary: 'unknown',
      groups: [],
      category: 'unknown',
      equipment: 'unknown',
    }
  );
}


// ---------------------------------------------------------------
// Inlined from _shared/context.ts
// ---------------------------------------------------------------
/**
 * Training context assembly.
 *
 * Reads the signed-in user's own records through the RLS-scoped client and
 * reduces them to the compact, deterministic summary the model is given.
 *
 * ## What is deliberately *not* sent
 *
 * Email address, avatar URL, community visibility and the sharing switches.
 * None of them help analyse training, so none of them are included. What is
 * sent is training data plus the two body metrics the user explicitly records
 * for this purpose (weight, optional body fat).
 *
 * ## What is sent
 *
 * Per the spec: previous workouts, exercises performed, previous weights / reps
 * / sets, total working sets per muscle group, last training date per muscle
 * group, rest duration between sets, recent workout frequency, recent personal
 * records, recorded sleep, body-weight and body-fat trend, and the plan under
 * evaluation.
 */


/** Weight a set carries toward a muscle group it works indirectly. */
const INDIRECT_SET_WEIGHT = 0.5;

interface SetRow {
  exercise_id: string;
  workout_date: string;
  set_number: number;
  weight_kg: number;
  effective_load_kg: number;
  reps: number;
  rest_before_seconds: number | null;
  is_pr: boolean;
}

interface MuscleGroupSummary {
  muscleGroup: string;
  setsLast7Days: number;
  setsLast28Days: number;
  volumeKgLast7Days: number;
  lastTrainedDate: string | null;
  daysSinceLastTrained: number | null;
}

interface ExerciseSummary {
  exerciseId: string;
  name: string;
  primaryMuscleGroup: string;
  movementPattern: string;
  sessions: number;
  sets: number;
  topWeightKg: number;
  averageReps: number;
  lastPerformedDate: string | null;
  averageRestSeconds: number | null;
}

interface TrainingContext {
  today: string;
  rangeStart: string;
  weightUnit: string;
  timezone: string;
  bodyWeightKg: number | null;
  bodyWeightTrend: { weekStart: string; weightKg: number; bodyFatPercentage: number | null }[];
  sessionsLast7Days: number;
  sessionsLast28Days: number;
  setsLast7Days: number;
  setsLast28Days: number;
  averageRestSeconds: number | null;
  sleep: { date: string; minutes: number }[];
  averageSleepMinutesLast7Days: number | null;
  cardioLast7Days: { activity: string; minutes: number; distanceKm: number }[];
  muscleGroups: MuscleGroupSummary[];
  exercises: ExerciseSummary[];
  recentPRs: {
    exercise: string;
    kind: string;
    value: number;
    previousValue: number | null;
    date: string;
  }[];
  /** Deterministic recovery read-out, so the model does not invent one. */
  recovery: { label: string; score: number; reasons: string[] };
}

/* ------------------------------------------------------------------ */
/* Date helpers (UTC-safe: all inputs are already `date` strings)      */
/* ------------------------------------------------------------------ */

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function shiftDays(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return isoDate(base);
}

function daysBetween(from: string, to: string): number {
  const a = new Date(`${from}T00:00:00Z`).getTime();
  const b = new Date(`${to}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

const round = (value: number, decimals = 1): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/* ------------------------------------------------------------------ */
/* Builder                                                             */
/* ------------------------------------------------------------------ */

async function buildTrainingContext(
  db: SupabaseClient,
  userId: string,
  options: { today?: string; lookbackDays?: number } = {},
): Promise<TrainingContext> {
  const today = options.today ?? isoDate(new Date());
  const lookbackDays = options.lookbackDays ?? 56;
  const rangeStart = shiftDays(today, -lookbackDays);
  const sevenDaysAgo = shiftDays(today, -6);
  const twentyEightDaysAgo = shiftDays(today, -27);

  const [profileResult, checkinsResult, setsResult, sessionsResult, sleepResult, prsResult, cardioResult, customResult] =
    await Promise.all([
      db
        .from('profiles')
        .select('weight_unit, timezone')
        .eq('id', userId)
        .maybeSingle(),
      db
        .from('weekly_checkins')
        .select('week_start_date, weight_kg, body_fat_percentage')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .gte('week_start_date', shiftDays(today, -180))
        .order('week_start_date', { ascending: true }),
      db
        .from('workout_sets')
        .select(
          'exercise_id, workout_date, set_number, weight_kg, effective_load_kg, reps, rest_before_seconds, is_pr',
        )
        .eq('user_id', userId)
        .is('deleted_at', null)
        .gte('workout_date', rangeStart)
        .lte('workout_date', today)
        .order('workout_date', { ascending: true })
        .limit(4000),
      db
        .from('workout_sessions')
        .select('workout_date, completion_status')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .neq('completion_status', 'abandoned')
        .gte('workout_date', rangeStart)
        .lte('workout_date', today),
      db
        .from('sleep_logs')
        .select('workout_date, duration_minutes')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .gte('workout_date', twentyEightDaysAgo)
        .lte('workout_date', today)
        .order('workout_date', { ascending: true }),
      db
        .from('personal_records')
        .select('exercise_name_snapshot, kind, value, previous_value, workout_date')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .gte('workout_date', twentyEightDaysAgo)
        .order('workout_date', { ascending: false })
        .limit(20),
      db
        .from('cardio_segments')
        .select('activity_type, duration_seconds, distance_km, cardio_sessions!inner(workout_date)')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .gte('cardio_sessions.workout_date', sevenDaysAgo),
      db
        .from('custom_exercises')
        .select('id, name, primary_muscle_group, muscle_groups')
        .eq('user_id', userId)
        .is('deleted_at', null),
    ]);

  const profile = (profileResult.data ?? null) as
    | { weight_unit: string; timezone: string }
    | null;

  const checkins = (checkinsResult.data ?? []) as {
    week_start_date: string;
    weight_kg: number;
    body_fat_percentage: number | null;
  }[];

  const sets = (setsResult.data ?? []) as SetRow[];
  const sessions = (sessionsResult.data ?? []) as { workout_date: string }[];
  const sleep = (sleepResult.data ?? []) as { workout_date: string; duration_minutes: number }[];
  const prs = (prsResult.data ?? []) as {
    exercise_name_snapshot: string;
    kind: string;
    value: number;
    previous_value: number | null;
    workout_date: string;
  }[];

  // Custom exercises let the summary name and group them properly instead of
  // showing a raw uuid.
  const customMeta = new Map<string, ExerciseMeta>();
  for (const row of (customResult.data ?? []) as {
    id: string;
    name: string;
    primary_muscle_group: string;
    muscle_groups: unknown;
  }[]) {
    customMeta.set(row.id, {
      name: row.name,
      primary: row.primary_muscle_group,
      groups: Array.isArray(row.muscle_groups)
        ? (row.muscle_groups as string[])
        : [row.primary_muscle_group],
      category: 'custom',
      equipment: 'custom',
    });
  }

  const resolve = (exerciseId: string): ExerciseMeta =>
    customMeta.get(exerciseId) ?? metaFor(exerciseId);

  /* --- Muscle groups ------------------------------------------- */
  const groupSets7 = new Map<string, number>();
  const groupSets28 = new Map<string, number>();
  const groupVolume7 = new Map<string, number>();
  const groupLastTrained = new Map<string, string>();

  /* --- Exercises ----------------------------------------------- */
  interface ExerciseAccumulator {
    meta: ExerciseMeta;
    dates: Set<string>;
    sets: number;
    topWeight: number;
    totalReps: number;
    restTotal: number;
    restCount: number;
    lastDate: string | null;
  }
  const exerciseAcc = new Map<string, ExerciseAccumulator>();

  let restTotal = 0;
  let restCount = 0;
  let setsLast7 = 0;
  let setsLast28 = 0;

  for (const set of sets) {
    const meta = resolve(set.exercise_id);
    const groups = meta.groups.length > 0 ? meta.groups : [meta.primary];
    const inLast7 = set.workout_date >= sevenDaysAgo;
    const inLast28 = set.workout_date >= twentyEightDaysAgo;

    if (inLast7) setsLast7 += 1;
    if (inLast28) setsLast28 += 1;

    for (const group of groups) {
      const weight = group === meta.primary ? 1 : INDIRECT_SET_WEIGHT;
      if (inLast7) {
        groupSets7.set(group, (groupSets7.get(group) ?? 0) + weight);
        groupVolume7.set(
          group,
          (groupVolume7.get(group) ?? 0) + set.effective_load_kg * set.reps * weight,
        );
      }
      if (inLast28) {
        groupSets28.set(group, (groupSets28.get(group) ?? 0) + weight);
      }
      const last = groupLastTrained.get(group);
      if (!last || set.workout_date > last) groupLastTrained.set(group, set.workout_date);
    }

    let accumulator = exerciseAcc.get(set.exercise_id);
    if (!accumulator) {
      accumulator = {
        meta,
        dates: new Set<string>(),
        sets: 0,
        topWeight: 0,
        totalReps: 0,
        restTotal: 0,
        restCount: 0,
        lastDate: null,
      };
      exerciseAcc.set(set.exercise_id, accumulator);
    }
    accumulator.dates.add(set.workout_date);
    accumulator.sets += 1;
    accumulator.topWeight = Math.max(accumulator.topWeight, set.weight_kg);
    accumulator.totalReps += set.reps;
    if (set.rest_before_seconds != null) {
      accumulator.restTotal += set.rest_before_seconds;
      accumulator.restCount += 1;
      restTotal += set.rest_before_seconds;
      restCount += 1;
    }
    if (!accumulator.lastDate || set.workout_date > accumulator.lastDate) {
      accumulator.lastDate = set.workout_date;
    }
  }

  const muscleGroups: MuscleGroupSummary[] = [
    ...new Set([...groupSets28.keys(), ...groupLastTrained.keys()]),
  ]
    .filter((group) => group !== 'unknown')
    .map((group) => {
      const lastTrained = groupLastTrained.get(group) ?? null;
      return {
        muscleGroup: group,
        setsLast7Days: Math.round(groupSets7.get(group) ?? 0),
        setsLast28Days: Math.round(groupSets28.get(group) ?? 0),
        volumeKgLast7Days: Math.round(groupVolume7.get(group) ?? 0),
        lastTrainedDate: lastTrained,
        daysSinceLastTrained: lastTrained ? daysBetween(lastTrained, today) : null,
      };
    })
    .sort((a, b) => b.setsLast7Days - a.setsLast7Days);

  const exercises: ExerciseSummary[] = [...exerciseAcc.entries()]
    .map(([exerciseId, accumulator]) => ({
      exerciseId,
      name: accumulator.meta.name,
      primaryMuscleGroup: accumulator.meta.primary,
      movementPattern: accumulator.meta.category,
      sessions: accumulator.dates.size,
      sets: accumulator.sets,
      topWeightKg: round(accumulator.topWeight),
      averageReps: accumulator.sets > 0 ? round(accumulator.totalReps / accumulator.sets) : 0,
      lastPerformedDate: accumulator.lastDate,
      averageRestSeconds:
        accumulator.restCount > 0 ? Math.round(accumulator.restTotal / accumulator.restCount) : null,
    }))
    .sort((a, b) => b.sets - a.sets)
    .slice(0, 40);

  /* --- Sessions, sleep, cardio --------------------------------- */
  const sessionDates = new Set(sessions.map((session) => session.workout_date));
  const sessionsLast7 = [...sessionDates].filter((date) => date >= sevenDaysAgo).length;
  const sessionsLast28 = [...sessionDates].filter((date) => date >= twentyEightDaysAgo).length;

  const sleepLast7 = sleep.filter((entry) => entry.workout_date >= sevenDaysAgo);
  const averageSleep =
    sleepLast7.length > 0
      ? Math.round(
          sleepLast7.reduce((sum, entry) => sum + entry.duration_minutes, 0) / sleepLast7.length,
        )
      : null;

  const cardioByActivity = new Map<string, { minutes: number; distanceKm: number }>();
  for (const row of (cardioResult.data ?? []) as {
    activity_type: string;
    duration_seconds: number;
    distance_km: number | null;
  }[]) {
    const bucket = cardioByActivity.get(row.activity_type) ?? { minutes: 0, distanceKm: 0 };
    bucket.minutes += row.duration_seconds / 60;
    bucket.distanceKm += row.distance_km ?? 0;
    cardioByActivity.set(row.activity_type, bucket);
  }

  const bodyWeightTrend = checkins.map((checkin) => ({
    weekStart: checkin.week_start_date,
    weightKg: Number(checkin.weight_kg),
    bodyFatPercentage:
      checkin.body_fat_percentage == null ? null : Number(checkin.body_fat_percentage),
  }));

  const recovery = computeRecovery({
    sessionsLast7Days: sessionsLast7,
    setsLast7Days: setsLast7,
    averageSleepMinutes: averageSleep,
    sleepNights: sleepLast7.length,
    muscleGroups,
  });

  return {
    today,
    rangeStart,
    weightUnit: profile?.weight_unit ?? 'kg',
    timezone: profile?.timezone ?? 'UTC',
    bodyWeightKg:
      bodyWeightTrend.length > 0 ? bodyWeightTrend[bodyWeightTrend.length - 1]!.weightKg : null,
    bodyWeightTrend,
    sessionsLast7Days: sessionsLast7,
    sessionsLast28Days: sessionsLast28,
    setsLast7Days: setsLast7,
    setsLast28Days: setsLast28,
    averageRestSeconds: restCount > 0 ? Math.round(restTotal / restCount) : null,
    sleep: sleep.map((entry) => ({ date: entry.workout_date, minutes: entry.duration_minutes })),
    averageSleepMinutesLast7Days: averageSleep,
    cardioLast7Days: [...cardioByActivity.entries()].map(([activity, bucket]) => ({
      activity,
      minutes: Math.round(bucket.minutes),
      distanceKm: round(bucket.distanceKm, 2),
    })),
    muscleGroups,
    exercises,
    recentPRs: prs.map((pr) => ({
      exercise: pr.exercise_name_snapshot,
      kind: pr.kind,
      value: Number(pr.value),
      previousValue: pr.previous_value == null ? null : Number(pr.previous_value),
      date: pr.workout_date,
    })),
    recovery,
  };
}

/**
 * Same deterministic recovery model the app uses, duplicated here so the model
 * is given the *computed* label rather than being asked to invent one. Kept
 * intentionally simple and in step with `src/utils/fatigue.ts`.
 */
function computeRecovery(input: {
  sessionsLast7Days: number;
  setsLast7Days: number;
  averageSleepMinutes: number | null;
  sleepNights: number;
  muscleGroups: MuscleGroupSummary[];
}): { label: string; score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 100;

  if (input.averageSleepMinutes == null || input.sleepNights === 0) {
    reasons.push('No sleep recorded in the last 7 days; sleep is excluded from this score.');
  } else if (input.averageSleepMinutes < 360) {
    score -= 22;
    reasons.push(
      `Average sleep ${Math.round(input.averageSleepMinutes)} minutes over ${input.sleepNights} recorded nights, below 6h.`,
    );
  } else if (input.averageSleepMinutes < 420) {
    score -= 10;
    reasons.push(
      `Average sleep ${Math.round(input.averageSleepMinutes)} minutes over ${input.sleepNights} recorded nights, below 7h.`,
    );
  } else if (input.averageSleepMinutes >= 480) {
    score += 5;
    reasons.push(`Average sleep ${Math.round(input.averageSleepMinutes)} minutes, at or above 8h.`);
  }

  if (input.sessionsLast7Days >= 7) {
    score -= 16;
    reasons.push(`${input.sessionsLast7Days} sessions in the last 7 days with no full rest day.`);
  } else if (input.sessionsLast7Days >= 6) {
    score -= 8;
    reasons.push(`${input.sessionsLast7Days} sessions in the last 7 days.`);
  }

  if (input.setsLast7Days >= 120) {
    score -= 16;
    reasons.push(`${input.setsLast7Days} working sets in the last 7 days, a high weekly workload.`);
  } else if (input.setsLast7Days >= 90) {
    score -= 8;
    reasons.push(`${input.setsLast7Days} working sets in the last 7 days.`);
  }

  const crowded = input.muscleGroups.filter(
    (group) =>
      group.daysSinceLastTrained != null &&
      group.daysSinceLastTrained <= 1 &&
      group.setsLast7Days >= 12,
  );
  if (crowded.length > 0) {
    score -= Math.min(20, crowded.length * 10);
    for (const group of crowded) {
      reasons.push(
        `${group.muscleGroup} trained ${group.daysSinceLastTrained === 0 ? 'today' : 'yesterday'} and already at ${group.setsLast7Days} sets this week.`,
      );
    }
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const label =
    clamped >= 75
      ? 'well_recovered'
      : clamped >= 50
        ? 'moderate_fatigue'
        : 'recovery_may_be_insufficient';

  return { label, score: clamped, reasons };
}


// ---------------------------------------------------------------
// Inlined from _shared/gemini.ts
// ---------------------------------------------------------------
/**
 * Gemini client for the Edge Functions.
 *
 * `GEMINI_API_KEY` is read from Edge Function secrets and never leaves the
 * server. `GEMINI_MODEL` is configurable so the model can be changed without a
 * redeploy of the app.
 *
 * ## Two request shapes
 *
 * Google documents structured output two ways, and which one a model accepts
 * depends on its generation:
 *
 * - 2.x models: `generationConfig.responseMimeType` + `generationConfig.responseSchema`,
 *   with upper-case type names (`OBJECT`, `STRING`, `ARRAY`).
 * - 3.x models: `generationConfig.responseFormat.text.{ mimeType, schema }`,
 *   taking a standard JSON Schema.
 *
 * Because the model name is a deployment setting, the shape is chosen from it,
 * and a 400 that complains about the config is retried with the other shape.
 * Either way the parsed result is validated before it is returned — the schema
 * is an optimisation, not the guarantee.
 */

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

/** Schema in the "upper-case type" dialect used by the 2.x request shape. */
type LegacySchema = Record<string, unknown>;
/** Standard JSON Schema, used by the 3.x request shape. */
type JsonSchema = Record<string, unknown>;

interface GeminiRequest {
  systemInstruction: string;
  prompt: string;
  /** Upper-case-type schema for 2.x models. */
  legacySchema: LegacySchema;
  /** JSON Schema for 3.x models. */
  jsonSchema: JsonSchema;
  /** Low by default: this is analysis, not creative writing. */
  temperature?: number;
  maxOutputTokens?: number;
}

type GeminiResult =
  | { ok: true; data: unknown; model: string }
  | { ok: false; status: number; message: string; detail?: unknown };

function resolveModel(): string {
  const configured = Deno.env.get('GEMINI_MODEL');
  return configured && configured.trim() !== '' ? configured.trim() : DEFAULT_MODEL;
}

function buildBody(request: GeminiRequest, model: string, useResponseFormat: boolean) {
  const generationConfig: Record<string, unknown> = {
    temperature: request.temperature ?? 0.35,
    maxOutputTokens: request.maxOutputTokens ?? 4096,
  };

  if (useResponseFormat) {
    generationConfig.responseFormat = {
      text: { mimeType: 'APPLICATION_JSON', schema: request.jsonSchema },
    };
  } else {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseSchema = request.legacySchema;
  }

  return {
    systemInstruction: { parts: [{ text: request.systemInstruction }] },
    contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
    generationConfig,
  };
}

async function post(
  model: string,
  body: unknown,
  apiKey: string,
): Promise<{ status: number; payload: unknown; raw: string }> {
  const response = await fetch(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
  });

  const raw = await response.text();
  let payload: unknown = null;
  try {
    payload = JSON.parse(raw);
  } catch {
    payload = null;
  }
  return { status: response.status, payload, raw };
}

async function callGemini(request: GeminiRequest): Promise<GeminiResult> {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey || apiKey.trim() === '') {
    return {
      ok: false,
      status: 500,
      message: 'GEMINI_API_KEY is not configured for this project.',
    };
  }

  const model = resolveModel();
  // 3.x models expect `responseFormat`; everything else the older pair.
  const preferResponseFormat = /^gemini-([3-9]|\d{2,})/.test(model);

  let attempt = await post(model, buildBody(request, model, preferResponseFormat), apiKey);

  // A 400 here is usually "unknown field in generationConfig". Retrying with
  // the other documented shape costs one request and makes the function work
  // across model generations.
  if (attempt.status === 400) {
    const retry = await post(model, buildBody(request, model, !preferResponseFormat), apiKey);
    if (retry.status < 400) attempt = retry;
    else {
      return {
        ok: false,
        status: 502,
        message: 'The AI provider rejected the request.',
        detail: attempt.payload ?? attempt.raw,
      };
    }
  }

  if (attempt.status === 429) {
    return { ok: false, status: 429, message: 'The AI provider is rate limiting requests.' };
  }
  if (attempt.status >= 400) {
    return {
      ok: false,
      status: 502,
      message: 'The AI provider returned an error.',
      detail: attempt.payload ?? attempt.raw,
    };
  }

  const text = extractText(attempt.payload);
  if (!text) {
    return {
      ok: false,
      status: 502,
      message: 'The AI provider returned no usable content.',
      detail: attempt.payload,
    };
  }

  const parsed = parseJsonLoosely(text);
  if (parsed === undefined) {
    return {
      ok: false,
      status: 502,
      message: 'The AI response was not valid JSON.',
      detail: text.slice(0, 500),
    };
  }

  return { ok: true, data: parsed, model };
}

/** Pull the first text part out of the candidates array. */
function extractText(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  const parts = (candidates[0] as { content?: { parts?: unknown } })?.content?.parts;
  if (!Array.isArray(parts)) return null;

  const chunks: string[] = [];
  for (const part of parts) {
    const value = (part as { text?: unknown }).text;
    if (typeof value === 'string') chunks.push(value);
  }
  const joined = chunks.join('').trim();
  return joined === '' ? null : joined;
}

/**
 * Parse model output as JSON, tolerating a markdown code fence or surrounding
 * prose. Returns `undefined` when nothing parseable is present — distinct from
 * a legitimate `null` result.
 */
function parseJsonLoosely(text: string): unknown {
  const attempt = (candidate: string): unknown => {
    try {
      return JSON.parse(candidate);
    } catch {
      return undefined;
    }
  };

  const direct = attempt(text);
  if (direct !== undefined) return direct;

  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    const result = attempt(fenced[1].trim());
    if (result !== undefined) return result;
  }

  // Last resort: the outermost object or array in the string.
  const firstBrace = text.search(/[[{]/);
  const lastBrace = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return attempt(text.slice(firstBrace, lastBrace + 1));
  }

  return undefined;
}


// ---------------------------------------------------------------
// Inlined from _shared/http.ts
// ---------------------------------------------------------------
/**
 * HTTP helpers shared by the Edge Functions.
 *
 * The functions are called from a native Android app rather than a browser, so
 * CORS is not strictly required — but `supabase functions serve` and any future
 * web client both need it, and getting it wrong produces confusing failures.
 */

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-api-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

/**
 * Error responses deliberately carry a short, safe message. Nothing about the
 * database, the prompt or the upstream provider leaks to the client; details go
 * to the function logs instead.
 */
function failure(status: number, message: string, logDetail?: unknown): Response {
  if (logDetail !== undefined) {
    console.error(`[${status}] ${message}`, logDetail);
  }
  return json({ error: message }, status);
}

function preflight(request: Request): Response | null {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (request.method !== 'POST') {
    return failure(405, 'Method not allowed.');
  }
  return null;
}

/** Parse a JSON body, returning null rather than throwing on malformed input. */
async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}


// ---------------------------------------------------------------
// Inlined from _shared/prompts.ts
// ---------------------------------------------------------------
/**
 * Prompts.
 *
 * Two constraints shape all of these:
 *
 * 1. **The model is a training-analysis assistant, not a clinician.** It is
 *    told so explicitly and told to refuse medical framing.
 * 2. **Every claim must cite recorded data.** The `evidence` field is required
 *    by the schema and the prompt repeats why: a suggestion the user cannot
 *    check against their own log is not actionable, and the validator drops
 *    any suggestion that arrives without it.
 */


const SYSTEM_INSTRUCTION = [
  'You are the training-analysis assistant inside WorkoutMaxxing, a strength-training log.',
  '',
  'Rules you must follow:',
  '- You analyse training. You are not a medical professional and must not diagnose,',
  '  prescribe, or comment on health conditions, medication, or nutrition for medical',
  '  purposes. If asked, say it is outside what you can assess.',
  '- Base every statement on the recorded data you are given. Quote the specific numbers',
  '  (sets, weights, reps, dates, days since last trained, sleep minutes) that support it.',
  '- Distinguish recorded facts from your own interpretation. Volume, set counts, rest',
  '  durations, sleep and records are recorded. Calorie figures and the recovery label are',
  '  documented estimates. Your conclusions are interpretation.',
  '- Never invent data. If something was not recorded, say it was not recorded and explain',
  '  what the user would need to log for you to assess it.',
  '- Be concrete and brief. No motivational filler, no praise padding.',
  '- Respond with JSON only, matching the requested schema exactly.',
].join('\n');

/** Compact, labelled rendering of the context so the model can quote it back. */
function renderContext(context: TrainingContext): string {
  const lines: string[] = [];

  lines.push('## Recorded training context');
  lines.push(`Today: ${context.today} (timezone ${context.timezone})`);
  lines.push(`Data window: ${context.rangeStart} to ${context.today}`);
  lines.push('');

  lines.push('### Body');
  lines.push(
    context.bodyWeightKg == null
      ? 'Body weight: not recorded'
      : `Current body weight: ${context.bodyWeightKg} kg`,
  );
  if (context.bodyWeightTrend.length > 0) {
    lines.push('Weekly check-ins (week start, weight kg, body fat %):');
    for (const point of context.bodyWeightTrend.slice(-10)) {
      lines.push(
        `- ${point.weekStart}: ${point.weightKg} kg, ${point.bodyFatPercentage ?? 'not recorded'}`,
      );
    }
  } else {
    lines.push('No weekly check-ins recorded.');
  }
  lines.push('');

  lines.push('### Frequency and load');
  lines.push(`Sessions in last 7 days: ${context.sessionsLast7Days}`);
  lines.push(`Sessions in last 28 days: ${context.sessionsLast28Days}`);
  lines.push(`Working sets in last 7 days: ${context.setsLast7Days}`);
  lines.push(
    `Average measured rest between sets: ${
      context.averageRestSeconds == null ? 'not recorded' : `${context.averageRestSeconds}s`
    }`,
  );
  lines.push('');

  lines.push('### Muscle groups');
  lines.push(
    'Attribution: a set counts 1.0 toward the primary muscle group and 0.5 toward each other group the exercise works.',
  );
  if (context.muscleGroups.length > 0) {
    lines.push('Group | sets 7d | sets 28d | volume kg 7d | last trained | days since');
    for (const group of context.muscleGroups) {
      lines.push(
        `${group.muscleGroup} | ${group.setsLast7Days} | ${group.setsLast28Days} | ${group.volumeKgLast7Days} | ${group.lastTrainedDate ?? 'never'} | ${group.daysSinceLastTrained ?? 'n/a'}`,
      );
    }
  } else {
    lines.push('No muscle-group volume recorded.');
  }
  lines.push('');

  lines.push('### Exercises performed');
  if (context.exercises.length > 0) {
    lines.push(
      'Exercise (id) | primary | pattern | sessions | sets | top kg | avg reps | last done | avg rest',
    );
    for (const exercise of context.exercises) {
      lines.push(
        `${exercise.name} (${exercise.exerciseId}) | ${exercise.primaryMuscleGroup} | ${exercise.movementPattern} | ${exercise.sessions} | ${exercise.sets} | ${exercise.topWeightKg} | ${exercise.averageReps} | ${exercise.lastPerformedDate ?? 'n/a'} | ${exercise.averageRestSeconds ?? 'not recorded'}`,
      );
    }
  } else {
    lines.push('No exercises performed in this window.');
  }
  lines.push('');

  lines.push('### Recent personal records');
  if (context.recentPRs.length > 0) {
    for (const pr of context.recentPRs) {
      lines.push(
        `- ${pr.date}: ${pr.exercise}, ${pr.kind} = ${pr.value}${pr.previousValue == null ? ' (first record)' : ` (previous ${pr.previousValue})`}`,
      );
    }
  } else {
    lines.push('No personal records in the last 28 days.');
  }
  lines.push('');

  lines.push('### Sleep');
  lines.push(
    `Average over last 7 days: ${
      context.averageSleepMinutesLast7Days == null
        ? 'not recorded'
        : `${context.averageSleepMinutesLast7Days} minutes`
    }`,
  );
  if (context.sleep.length > 0) {
    lines.push('Nightly (date, minutes), attributed to the wake-up date:');
    for (const entry of context.sleep.slice(-14)) {
      lines.push(`- ${entry.date}: ${entry.minutes}`);
    }
  } else {
    lines.push('No sleep recorded in the last 28 days.');
  }
  lines.push('');

  lines.push('### Cardio, last 7 days');
  if (context.cardioLast7Days.length > 0) {
    for (const entry of context.cardioLast7Days) {
      lines.push(`- ${entry.activity}: ${entry.minutes} min, ${entry.distanceKm} km`);
    }
  } else {
    lines.push('No cardio recorded in the last 7 days.');
  }
  lines.push('');

  lines.push('### Recovery indicator (deterministic, already computed)');
  lines.push(`Label: ${context.recovery.label} (score ${context.recovery.score}/100)`);
  for (const reason of context.recovery.reasons) {
    lines.push(`- ${reason}`);
  }
  lines.push(
    'This is a transparent score over recorded sessions, sets, muscle-group spacing and sleep. It is not a physiological measurement. Do not recompute it; reference it.',
  );

  return lines.join('\n');
}

interface PlanPayload {
  weekStartDate: string;
  days: {
    date: string;
    isRestDay: boolean;
    muscleGroups: string[];
    exercises: {
      exerciseId: string;
      name: string;
      targetSets: number;
      targetRepsMin: number;
      targetRepsMax: number;
      targetRestSeconds: number;
    }[];
  }[];
}

function renderPlan(plan: PlanPayload): string {
  const lines: string[] = [];
  lines.push('## Plan under evaluation');
  lines.push(`Week beginning ${plan.weekStartDate} (Monday).`);
  lines.push('');

  for (const day of plan.days) {
    if (day.isRestDay) {
      lines.push(`### ${day.date} — REST DAY`);
      lines.push('');
      continue;
    }
    if (day.exercises.length === 0) {
      lines.push(`### ${day.date} — nothing planned`);
      lines.push('');
      continue;
    }
    lines.push(
      `### ${day.date} — ${day.muscleGroups.length > 0 ? day.muscleGroups.join(' + ') : 'no muscle group selected'}`,
    );
    lines.push('Exercise (id) | sets | rep range | rest');
    for (const exercise of day.exercises) {
      lines.push(
        `${exercise.name} (${exercise.exerciseId}) | ${exercise.targetSets} | ${exercise.targetRepsMin}-${exercise.targetRepsMax} | ${exercise.targetRestSeconds}s`,
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

/** Prompt for the plan review. */
function planAnalysisPrompt(context: TrainingContext, plan: PlanPayload): string {
  return [
    renderContext(context),
    '',
    renderPlan(plan),
    '',
    '## Your task',
    'Evaluate the planned week above against the recorded history. Identify, where the data supports it:',
    '1. Excessive training volume for a muscle group.',
    '2. Insufficient recovery between sessions for the same muscle group.',
    '3. Unnecessary duplication — several exercises covering the same movement pattern on one day.',
    '4. Exercises that could be removed or replaced, and what should replace them.',
    '5. Opportunities for progression, based on previous weights and reps for that exact exercise.',
    '6. Muscle groups that look undertrained relative to the rest of the plan.',
    '7. Days whose volume should be reduced given recent load or recorded sleep.',
    '',
    'For every suggestion you must fill:',
    '- `what`: the change, in one sentence.',
    '- `why`: the reasoning.',
    '- `evidence`: the specific recorded numbers from the context above that justify it.',
    '- `targetDate`: the plan day it applies to, as YYYY-MM-DD, when it applies to one day.',
    '- `targetExerciseId`: the exercise id exactly as written in the plan, when it applies to one exercise.',
    '- `replacementExerciseId`: for a replacement or addition, an exercise id that appears in the',
    '  context or the plan. Do not invent ids.',
    '- `suggestedSets`: for a volume change, the set count you recommend.',
    '',
    'Return at most 6 suggestions, highest value first. If the plan looks reasonable, return an',
    'empty suggestions array and say so in the summary — do not manufacture problems.',
    'Never restate the plan as if you had already changed it: the user accepts or rejects each',
    'suggestion themselves.',
  ].join('\n');
}

/** Prompt for the weekly / date-range narrative report. */
function reportPrompt(
  context: TrainingContext,
  range: { start: string; end: string },
  label: string,
): string {
  return [
    renderContext(context),
    '',
    `## Period under review: ${range.start} to ${range.end} (${label})`,
    '',
    '## Your task',
    'Write the analysis section of this training report.',
    '',
    '- `summary`: three or four sentences on what actually happened in this period —',
    '  consistency, volume, progression, recovery.',
    '- `observations`: up to five specific findings. Each needs a short title, a detail',
    '  paragraph, and the recorded numbers it rests on.',
    '- `nextPeriodSuggestions`: two to four concrete changes for the next period.',
    '',
    'Cover progression on the main lifts, balance across muscle groups, session frequency,',
    'recorded sleep against training load, and cardio if any was recorded. Where a metric was',
    'not recorded, say so and name what to log rather than guessing.',
    'Do not give medical, injury or nutritional advice.',
  ].join('\n');
}


// ---------------------------------------------------------------
// Inlined from _shared/schemas.ts
// ---------------------------------------------------------------
/**
 * Response schemas and server-side validation.
 *
 * Each shape is declared twice because the two Gemini request dialects use
 * different schema vocabularies (see `_shared/gemini.ts`). The validators below
 * are the actual guarantee: the client also validates, but a malformed response
 * must never reach the database, so it is rejected here first.
 */

/* ------------------------------------------------------------------ */
/* Plan analysis                                                       */
/* ------------------------------------------------------------------ */

const PLAN_ACTIONS = [
  'remove_exercise',
  'replace_exercise',
  'reduce_volume',
  'increase_volume',
  'add_exercise',
  'add_rest',
] as const;

const SEVERITIES = ['info', 'suggested', 'important'] as const;

const PLAN_ANALYSIS_LEGACY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    undertrained: { type: 'ARRAY', items: { type: 'STRING' } },
    overloaded: { type: 'ARRAY', items: { type: 'STRING' } },
    suggestions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          action: { type: 'STRING', enum: [...PLAN_ACTIONS] },
          targetDate: { type: 'STRING' },
          targetExerciseId: { type: 'STRING' },
          replacementExerciseId: { type: 'STRING' },
          what: { type: 'STRING' },
          why: { type: 'STRING' },
          evidence: { type: 'STRING' },
          suggestedSets: { type: 'INTEGER' },
          severity: { type: 'STRING', enum: [...SEVERITIES] },
        },
        required: ['id', 'action', 'what', 'why', 'evidence', 'severity'],
      },
    },
  },
  required: ['summary', 'suggestions'],
};

const PLAN_ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Two or three sentences on the plan as a whole.',
    },
    undertrained: { type: 'array', items: { type: 'string' } },
    overloaded: { type: 'array', items: { type: 'string' } },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          action: { type: 'string', enum: [...PLAN_ACTIONS] },
          targetDate: { type: 'string', description: 'YYYY-MM-DD of the plan day, or empty.' },
          targetExerciseId: { type: 'string' },
          replacementExerciseId: { type: 'string' },
          what: { type: 'string', description: 'What should change.' },
          why: { type: 'string', description: 'Why it should change.' },
          evidence: {
            type: 'string',
            description: 'Which recorded numbers support this, quoted from the context.',
          },
          suggestedSets: { type: 'integer' },
          severity: { type: 'string', enum: [...SEVERITIES] },
        },
        required: ['id', 'action', 'what', 'why', 'evidence', 'severity'],
      },
    },
  },
  required: ['summary', 'suggestions'],
};

interface ValidatedPlanAnalysis {
  summary: string;
  undertrained: string[];
  overloaded: string[];
  suggestions: {
    id: string;
    action: string;
    targetDate: string | null;
    targetExerciseId: string | null;
    replacementExerciseId: string | null;
    what: string;
    why: string;
    evidence: string;
    suggestedSets: number | null;
    severity: string;
  }[];
}

/**
 * Validate a plan analysis.
 *
 * Suggestions missing any of what / why / evidence are dropped rather than
 * passed through: a recommendation the user cannot evaluate is worse than no
 * recommendation. Returns null only when the response is unusable entirely.
 */
function validatePlanAnalysis(input: unknown): ValidatedPlanAnalysis | null {
  if (!isRecord(input)) return null;
  const summary = asText(input.summary);
  if (!summary) return null;

  const rawSuggestions = Array.isArray(input.suggestions) ? input.suggestions : [];
  const suggestions: ValidatedPlanAnalysis['suggestions'] = [];

  for (const [index, raw] of rawSuggestions.entries()) {
    if (!isRecord(raw)) continue;
    const action = asText(raw.action);
    const what = asText(raw.what);
    const why = asText(raw.why);
    const evidence = asText(raw.evidence);
    if (!action || !(PLAN_ACTIONS as readonly string[]).includes(action)) continue;
    if (!what || !why || !evidence) continue;

    const severity = asText(raw.severity);
    suggestions.push({
      id: asText(raw.id) ?? `suggestion-${index + 1}`,
      action,
      targetDate: asIsoDate(raw.targetDate),
      targetExerciseId: asText(raw.targetExerciseId),
      replacementExerciseId: asText(raw.replacementExerciseId),
      what,
      why,
      evidence,
      suggestedSets: asPositiveInt(raw.suggestedSets),
      severity: severity && (SEVERITIES as readonly string[]).includes(severity) ? severity : 'suggested',
    });
  }

  return {
    summary,
    undertrained: asTextArray(input.undertrained),
    overloaded: asTextArray(input.overloaded),
    suggestions,
  };
}

/* ------------------------------------------------------------------ */
/* Narrative analysis (reports)                                        */
/* ------------------------------------------------------------------ */

const NARRATIVE_LEGACY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    observations: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          detail: { type: 'STRING' },
          evidence: { type: 'STRING' },
        },
        required: ['title', 'detail', 'evidence'],
      },
    },
    nextPeriodSuggestions: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['summary', 'observations', 'nextPeriodSuggestions'],
};

const NARRATIVE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: 'Three or four sentences on the period.' },
    observations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          detail: { type: 'string' },
          evidence: {
            type: 'string',
            description: 'The recorded numbers this observation rests on.',
          },
        },
        required: ['title', 'detail', 'evidence'],
      },
    },
    nextPeriodSuggestions: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'observations', 'nextPeriodSuggestions'],
};

interface ValidatedNarrative {
  summary: string;
  observations: { title: string; detail: string; evidence: string }[];
  nextPeriodSuggestions: string[];
}

function validateNarrative(input: unknown): ValidatedNarrative | null {
  if (!isRecord(input)) return null;
  const summary = asText(input.summary);
  if (!summary) return null;

  const observations: ValidatedNarrative['observations'] = [];
  for (const raw of Array.isArray(input.observations) ? input.observations : []) {
    if (!isRecord(raw)) continue;
    const title = asText(raw.title);
    const detail = asText(raw.detail);
    if (!title || !detail) continue;
    observations.push({
      title,
      detail,
      evidence: asText(raw.evidence) ?? 'Not stated',
    });
  }

  return {
    summary,
    observations,
    nextPeriodSuggestions: asTextArray(input.nextPeriodSuggestions),
  };
}

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asText(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function asTextArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => asText(entry))
    .filter((entry): entry is string => entry !== null);
}

function asIsoDate(value: unknown): string | null {
  const text = asText(value);
  if (!text) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function asPositiveInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  return rounded > 0 && rounded <= 30 ? rounded : null;
}


// ---------------------------------------------------------------
// Inlined from analyze-workout-plan/index.ts
// ---------------------------------------------------------------
/**
 * `analyze-workout-plan`
 *
 * Reviews a planned training week against the user's recorded history.
 *
 * Security contract:
 * - The user id comes from the verified JWT. A `userId` in the body is ignored.
 * - All history is read through an RLS-scoped client, so the function can only
 *   see the caller's own rows even if it tried to do otherwise.
 * - `GEMINI_API_KEY` stays in Edge Function secrets.
 *
 * The plan itself is accepted from the request body, because a week planned
 * offline may not have reached Postgres yet and the user should still be able
 * to ask for a review the moment they reconnect. That is input to analyse, not
 * a claim about identity: the server falls back to the stored plan when the
 * body does not carry one.
 */


interface RequestBody {
  weekStartDate?: string;
  plan?: PlanPayload;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

Deno.serve(async (request: Request) => {
  const early = preflight(request);
  if (early) return early;

  const auth = await authenticate(request);
  if (!auth.ok) return failure(auth.status, auth.message);
  const { userId, db } = auth.context;

  const body = await readJson<RequestBody>(request);
  if (!body) return failure(400, 'Expected a JSON body.');

  const weekStartDate = body.weekStartDate;
  if (!weekStartDate || !ISO_DATE.test(weekStartDate)) {
    return failure(400, 'weekStartDate must be a YYYY-MM-DD date.');
  }

  // Prefer the plan the client sent (it may be newer than what has synced),
  // but fall back to the stored plan so the function is useful on its own.
  let plan = sanitisePlan(body.plan, weekStartDate);
  if (!plan) {
    plan = await loadStoredPlan(db, userId, weekStartDate);
  }
  if (!plan || plan.days.every((day) => day.isRestDay || day.exercises.length === 0)) {
    return failure(400, 'There is nothing planned for that week to review.');
  }

  let context;
  try {
    context = await buildTrainingContext(db, userId);
  } catch (error) {
    return failure(500, 'Could not read your training history.', error);
  }

  const result = await callGemini({
    systemInstruction: SYSTEM_INSTRUCTION,
    prompt: planAnalysisPrompt(context, plan),
    legacySchema: PLAN_ANALYSIS_LEGACY_SCHEMA,
    jsonSchema: PLAN_ANALYSIS_JSON_SCHEMA,
    temperature: 0.3,
  });

  if (!result.ok) return failure(result.status, result.message, result.detail);

  const validated = validatePlanAnalysis(result.data);
  if (!validated) {
    return failure(502, 'The AI response did not match the expected shape.', result.data);
  }

  // Drop suggestions that point at an exercise or day not actually in the plan,
  // so the client never shows an action that cannot be applied.
  const planDates = new Set(plan.days.map((day) => day.date));
  const plannedExerciseIds = new Set(
    plan.days.flatMap((day) => day.exercises.map((exercise) => exercise.exerciseId)),
  );

  const suggestions = validated.suggestions.filter((suggestion) => {
    if (suggestion.targetDate && !planDates.has(suggestion.targetDate)) return false;
    if (
      (suggestion.action === 'remove_exercise' ||
        suggestion.action === 'replace_exercise') &&
      (!suggestion.targetExerciseId || !plannedExerciseIds.has(suggestion.targetExerciseId))
    ) {
      return false;
    }
    return true;
  });

  return json({
    summary: validated.summary,
    suggestions,
    undertrained: validated.undertrained,
    overloaded: validated.overloaded,
    generatedAt: new Date().toISOString(),
    model: result.model,
  });
});

/** Validate and trim the client-supplied plan. Returns null when unusable. */
function sanitisePlan(input: unknown, weekStartDate: string): PlanPayload | null {
  if (typeof input !== 'object' || input === null) return null;
  const raw = input as Record<string, unknown>;
  if (!Array.isArray(raw.days)) return null;

  const days: PlanPayload['days'] = [];
  for (const entry of raw.days.slice(0, 7)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const day = entry as Record<string, unknown>;
    const date = typeof day.date === 'string' && ISO_DATE.test(day.date) ? day.date : null;
    if (!date) continue;

    const exercises: PlanPayload['days'][number]['exercises'] = [];
    for (const item of Array.isArray(day.exercises) ? day.exercises.slice(0, 20) : []) {
      if (typeof item !== 'object' || item === null) continue;
      const exercise = item as Record<string, unknown>;
      const exerciseId = typeof exercise.exerciseId === 'string' ? exercise.exerciseId : null;
      if (!exerciseId) continue;
      exercises.push({
        exerciseId,
        name: typeof exercise.name === 'string' ? exercise.name : exerciseId,
        targetSets: clampInt(exercise.targetSets, 1, 30, 3),
        targetRepsMin: clampInt(exercise.targetRepsMin, 1, 600, 8),
        targetRepsMax: clampInt(exercise.targetRepsMax, 1, 600, 12),
        targetRestSeconds: clampInt(exercise.targetRestSeconds, 0, 3600, 90),
      });
    }

    days.push({
      date,
      isRestDay: day.isRestDay === true,
      muscleGroups: Array.isArray(day.muscleGroups)
        ? day.muscleGroups.filter((group): group is string => typeof group === 'string').slice(0, 2)
        : [],
      exercises,
    });
  }

  if (days.length === 0) return null;
  return { weekStartDate, days };
}

/** Read the plan from Postgres when the client did not send one. */
async function loadStoredPlan(
  db: SupabaseClient,
  userId: string,
  weekStartDate: string,
): Promise<PlanPayload | null> {
  const { data: planRow } = await db
    .from('workout_plans')
    .select('id')
    .eq('user_id', userId)
    .eq('week_start_date', weekStartDate)
    .is('deleted_at', null)
    .maybeSingle();

  const planId = (planRow as { id?: string } | null)?.id;
  if (!planId) return null;

  const { data: dayRows } = await db
    .from('plan_days')
    .select('id, workout_date, is_rest_day, muscle_groups')
    .eq('plan_id', planId)
    .is('deleted_at', null)
    .order('workout_date', { ascending: true });

  const days = (dayRows ?? []) as {
    id: string;
    workout_date: string;
    is_rest_day: boolean;
    muscle_groups: unknown;
  }[];
  if (days.length === 0) return null;

  const { data: exerciseRows } = await db
    .from('planned_exercises')
    .select(
      'plan_day_id, exercise_id, exercise_name_snapshot, target_sets, target_reps_min, target_reps_max, target_rest_seconds, sort_order',
    )
    .in('plan_day_id', days.map((day) => day.id))
    .is('deleted_at', null)
    .order('sort_order', { ascending: true });

  const byDay = new Map<string, PlanPayload['days'][number]['exercises']>();
  for (const row of (exerciseRows ?? []) as {
    plan_day_id: string;
    exercise_id: string;
    exercise_name_snapshot: string;
    target_sets: number;
    target_reps_min: number;
    target_reps_max: number;
    target_rest_seconds: number;
  }[]) {
    const list = byDay.get(row.plan_day_id) ?? [];
    list.push({
      exerciseId: row.exercise_id,
      name: row.exercise_name_snapshot,
      targetSets: row.target_sets,
      targetRepsMin: row.target_reps_min,
      targetRepsMax: row.target_reps_max,
      targetRestSeconds: row.target_rest_seconds,
    });
    byDay.set(row.plan_day_id, list);
  }

  return {
    weekStartDate,
    days: days.map((day) => ({
      date: day.workout_date,
      isRestDay: day.is_rest_day,
      muscleGroups: Array.isArray(day.muscle_groups) ? (day.muscle_groups as string[]) : [],
      exercises: byDay.get(day.id) ?? [],
    })),
  };
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

