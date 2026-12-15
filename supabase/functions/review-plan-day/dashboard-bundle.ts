/**
 * GENERATED FILE — DO NOT EDIT BY HAND, DO NOT DEPLOY WITH THE CLI.
 *
 * Self-contained bundle of the "review-plan-day" Edge Function, produced by
 * `scripts/bundle-edge-functions.mjs` from the modular source in
 * `supabase/functions/_shared/` and `supabase/functions/review-plan-day/index.ts`.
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
 * Catalogue version: 2
 * Exercises: 205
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
  'cable-chest-fly': {
    name: "Cable Chest Fly",
    primary: 'chest',
    groups: ["chest"],
    category: 'isolation',
    equipment: 'cable',
  },
  'chest-press-machine': {
    name: "Chest Press Machine",
    primary: 'chest',
    groups: ["chest","triceps"],
    category: 'horizontal_push',
    equipment: 'machine',
  },
  'decline-bench-press': {
    name: "Decline Bench Press",
    primary: 'chest',
    groups: ["chest","triceps"],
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
  'incline-barbell-bench-press': {
    name: "Incline Barbell Bench Press",
    primary: 'chest',
    groups: ["chest","shoulders","triceps"],
    category: 'horizontal_push',
    equipment: 'barbell',
  },
  'incline-dumbbell-press': {
    name: "Incline Dumbbell Press",
    primary: 'chest',
    groups: ["chest","shoulders","triceps"],
    category: 'horizontal_push',
    equipment: 'dumbbell',
  },
  'pec-deck': {
    name: "Pec Deck",
    primary: 'chest',
    groups: ["chest"],
    category: 'isolation',
    equipment: 'machine',
  },
  'push-ups': {
    name: "Push-ups",
    primary: 'chest',
    groups: ["chest","triceps","core"],
    category: 'horizontal_push',
    equipment: 'bodyweight',
  },
  'assisted-chest-dips': {
    name: "Assisted Chest Dips",
    primary: 'chest',
    groups: ["chest","triceps","shoulders"],
    category: 'horizontal_push',
    equipment: 'assisted_machine',
  },
  'barbell-floor-press': {
    name: "Barbell Floor Press",
    primary: 'chest',
    groups: ["chest","triceps","shoulders"],
    category: 'horizontal_push',
    equipment: 'barbell',
  },
  'chest-dips': {
    name: "Chest Dips",
    primary: 'chest',
    groups: ["chest","triceps","shoulders"],
    category: 'horizontal_push',
    equipment: 'bodyweight',
  },
  'close-grip-dumbbell-press': {
    name: "Close-Grip Dumbbell Press",
    primary: 'chest',
    groups: ["chest","triceps"],
    category: 'horizontal_push',
    equipment: 'dumbbell',
  },
  'decline-chest-press-machine': {
    name: "Decline Chest Press Machine",
    primary: 'chest',
    groups: ["chest","triceps"],
    category: 'horizontal_push',
    equipment: 'machine',
  },
  'decline-dumbbell-fly': {
    name: "Decline Dumbbell Fly",
    primary: 'chest',
    groups: ["chest"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'decline-dumbbell-press': {
    name: "Decline Dumbbell Press",
    primary: 'chest',
    groups: ["chest","triceps"],
    category: 'horizontal_push',
    equipment: 'dumbbell',
  },
  'decline-push-ups': {
    name: "Decline Push-Ups",
    primary: 'chest',
    groups: ["chest","shoulders","triceps","core"],
    category: 'horizontal_push',
    equipment: 'bodyweight',
  },
  'dumbbell-chest-fly': {
    name: "Dumbbell Chest Fly",
    primary: 'chest',
    groups: ["chest"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'dumbbell-floor-press': {
    name: "Dumbbell Floor Press",
    primary: 'chest',
    groups: ["chest","triceps","shoulders"],
    category: 'horizontal_push',
    equipment: 'dumbbell',
  },
  'high-to-low-cable-fly': {
    name: "High-to-Low Cable Fly",
    primary: 'chest',
    groups: ["chest"],
    category: 'isolation',
    equipment: 'cable',
  },
  'incline-cable-press': {
    name: "Incline Cable Press",
    primary: 'chest',
    groups: ["chest","shoulders","triceps"],
    category: 'horizontal_push',
    equipment: 'cable',
  },
  'incline-chest-press-machine': {
    name: "Incline Chest Press Machine",
    primary: 'chest',
    groups: ["chest","shoulders","triceps"],
    category: 'horizontal_push',
    equipment: 'machine',
  },
  'incline-dumbbell-fly': {
    name: "Incline Dumbbell Fly",
    primary: 'chest',
    groups: ["chest","shoulders"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'incline-push-ups': {
    name: "Incline Push-Ups",
    primary: 'chest',
    groups: ["chest","triceps","core"],
    category: 'horizontal_push',
    equipment: 'bodyweight',
  },
  'low-to-high-cable-fly': {
    name: "Low-to-High Cable Fly",
    primary: 'chest',
    groups: ["chest","shoulders"],
    category: 'isolation',
    equipment: 'cable',
  },
  'plate-loaded-chest-press': {
    name: "Plate-Loaded Chest Press",
    primary: 'chest',
    groups: ["chest","triceps","shoulders"],
    category: 'horizontal_push',
    equipment: 'machine',
  },
  'single-arm-cable-fly': {
    name: "Single-Arm Cable Fly",
    primary: 'chest',
    groups: ["chest"],
    category: 'isolation',
    equipment: 'cable',
  },
  'smith-machine-bench-press': {
    name: "Smith Machine Bench Press",
    primary: 'chest',
    groups: ["chest","triceps","shoulders"],
    category: 'horizontal_push',
    equipment: 'smith_machine',
  },
  'smith-machine-decline-press': {
    name: "Smith Machine Decline Press",
    primary: 'chest',
    groups: ["chest","triceps"],
    category: 'horizontal_push',
    equipment: 'smith_machine',
  },
  'smith-machine-incline-press': {
    name: "Smith Machine Incline Press",
    primary: 'chest',
    groups: ["chest","shoulders","triceps"],
    category: 'horizontal_push',
    equipment: 'smith_machine',
  },
  'cable-chest-press': {
    name: "Standing Cable Chest Press",
    primary: 'chest',
    groups: ["chest","triceps","shoulders"],
    category: 'horizontal_push',
    equipment: 'cable',
  },
  'wide-grip-push-ups': {
    name: "Wide-Grip Push-Ups",
    primary: 'chest',
    groups: ["chest","triceps","core"],
    category: 'horizontal_push',
    equipment: 'bodyweight',
  },
  'assisted-pull-ups': {
    name: "Assisted Pull-ups",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'vertical_pull',
    equipment: 'assisted_machine',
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
  'seated-cable-row': {
    name: "Seated Cable Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'cable',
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
  'assisted-chin-ups': {
    name: "Assisted Chin-Ups",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'vertical_pull',
    equipment: 'assisted_machine',
  },
  'back-extension': {
    name: "Back Extension",
    primary: 'back',
    groups: ["back","glutes","legs"],
    category: 'hinge',
    equipment: 'bodyweight',
  },
  'barbell-shrug': {
    name: "Barbell Shrug",
    primary: 'back',
    groups: ["back"],
    category: 'isolation',
    equipment: 'barbell',
  },
  'cable-shrug': {
    name: "Cable Shrug",
    primary: 'back',
    groups: ["back"],
    category: 'isolation',
    equipment: 'cable',
  },
  'chest-supported-dumbbell-row': {
    name: "Chest-Supported Dumbbell Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'dumbbell',
  },
  'chin-ups': {
    name: "Chin-Ups",
    primary: 'back',
    groups: ["back","biceps","core"],
    category: 'vertical_pull',
    equipment: 'bodyweight',
  },
  'close-grip-lat-pulldown': {
    name: "Close-Grip Lat Pulldown",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'vertical_pull',
    equipment: 'cable',
  },
  'dumbbell-bent-over-row': {
    name: "Dumbbell Bent-Over Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'dumbbell',
  },
  'dumbbell-pullover': {
    name: "Dumbbell Pullover",
    primary: 'back',
    groups: ["back","chest"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'dumbbell-shrug': {
    name: "Dumbbell Shrug",
    primary: 'back',
    groups: ["back"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'inverted-row': {
    name: "Inverted Row",
    primary: 'back',
    groups: ["back","biceps","core"],
    category: 'horizontal_pull',
    equipment: 'bodyweight',
  },
  'landmine-meadows-row': {
    name: "Landmine Meadows Row",
    primary: 'back',
    groups: ["back","biceps","core"],
    category: 'horizontal_pull',
    equipment: 'barbell',
  },
  'neutral-grip-lat-pulldown': {
    name: "Neutral-Grip Lat Pulldown",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'vertical_pull',
    equipment: 'cable',
  },
  'neutral-grip-pull-ups': {
    name: "Neutral-Grip Pull-Ups",
    primary: 'back',
    groups: ["back","biceps","core"],
    category: 'vertical_pull',
    equipment: 'bodyweight',
  },
  'pendlay-row': {
    name: "Pendlay Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'barbell',
  },
  'plate-loaded-row': {
    name: "Plate-Loaded Chest-Supported Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'machine',
  },
  'machine-lat-pulldown': {
    name: "Plate-Loaded Lat Pulldown",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'vertical_pull',
    equipment: 'machine',
  },
  'rack-pull': {
    name: "Rack Pull",
    primary: 'back',
    groups: ["back","legs","glutes"],
    category: 'hinge',
    equipment: 'barbell',
  },
  'reverse-grip-lat-pulldown': {
    name: "Reverse-Grip Lat Pulldown",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'vertical_pull',
    equipment: 'cable',
  },
  'seal-row': {
    name: "Seal Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'barbell',
  },
  'single-arm-cable-row': {
    name: "Single-Arm Cable Row",
    primary: 'back',
    groups: ["back","biceps","core"],
    category: 'horizontal_pull',
    equipment: 'cable',
  },
  'single-arm-lat-pulldown': {
    name: "Single-Arm Lat Pulldown",
    primary: 'back',
    groups: ["back","biceps","core"],
    category: 'vertical_pull',
    equipment: 'cable',
  },
  'smith-machine-row': {
    name: "Smith Machine Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'smith_machine',
  },
  'smith-machine-shrug': {
    name: "Smith Machine Shrug",
    primary: 'back',
    groups: ["back"],
    category: 'isolation',
    equipment: 'smith_machine',
  },
  't-bar-row': {
    name: "T-Bar Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'machine',
  },
  'underhand-barbell-row': {
    name: "Underhand Barbell Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'barbell',
  },
  'wide-grip-pull-ups': {
    name: "Wide-Grip Pull-Ups",
    primary: 'back',
    groups: ["back","biceps","core"],
    category: 'vertical_pull',
    equipment: 'bodyweight',
  },
  'wide-grip-seated-cable-row': {
    name: "Wide-Grip Seated Cable Row",
    primary: 'back',
    groups: ["back","biceps"],
    category: 'horizontal_pull',
    equipment: 'cable',
  },
  'barbell-overhead-press': {
    name: "Barbell Overhead Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps","core"],
    category: 'vertical_push',
    equipment: 'barbell',
  },
  'dumbbell-shoulder-press': {
    name: "Dumbbell Shoulder Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps"],
    category: 'vertical_push',
    equipment: 'dumbbell',
  },
  'face-pulls': {
    name: "Face Pulls",
    primary: 'shoulders',
    groups: ["shoulders","back"],
    category: 'isolation',
    equipment: 'cable',
  },
  'front-raises': {
    name: "Front Raises",
    primary: 'shoulders',
    groups: ["shoulders"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'lateral-raises': {
    name: "Lateral Raises",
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
  'arnold-press': {
    name: "Arnold Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps"],
    category: 'vertical_push',
    equipment: 'dumbbell',
  },
  'barbell-front-raise': {
    name: "Barbell Front Raise",
    primary: 'shoulders',
    groups: ["shoulders"],
    category: 'isolation',
    equipment: 'barbell',
  },
  'barbell-upright-row': {
    name: "Barbell Upright Row",
    primary: 'shoulders',
    groups: ["shoulders","back"],
    category: 'isolation',
    equipment: 'barbell',
  },
  'cable-front-raise': {
    name: "Cable Front Raise",
    primary: 'shoulders',
    groups: ["shoulders"],
    category: 'isolation',
    equipment: 'cable',
  },
  'cable-lateral-raise': {
    name: "Cable Lateral Raise",
    primary: 'shoulders',
    groups: ["shoulders"],
    category: 'isolation',
    equipment: 'cable',
  },
  'cable-rear-delt-fly': {
    name: "Cable Rear Delt Fly",
    primary: 'shoulders',
    groups: ["shoulders","back"],
    category: 'isolation',
    equipment: 'cable',
  },
  'cable-upright-row': {
    name: "Cable Upright Row",
    primary: 'shoulders',
    groups: ["shoulders","back"],
    category: 'isolation',
    equipment: 'cable',
  },
  'dumbbell-upright-row': {
    name: "Dumbbell Upright Row",
    primary: 'shoulders',
    groups: ["shoulders","back"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'landmine-press': {
    name: "Landmine Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps","chest","core"],
    category: 'vertical_push',
    equipment: 'barbell',
  },
  'leaning-cable-lateral-raise': {
    name: "Leaning Cable Lateral Raise",
    primary: 'shoulders',
    groups: ["shoulders"],
    category: 'isolation',
    equipment: 'cable',
  },
  'machine-lateral-raise': {
    name: "Machine Lateral Raise",
    primary: 'shoulders',
    groups: ["shoulders"],
    category: 'isolation',
    equipment: 'machine',
  },
  'machine-shoulder-press': {
    name: "Machine Shoulder Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps"],
    category: 'vertical_push',
    equipment: 'machine',
  },
  'pike-push-ups': {
    name: "Pike Push-Ups",
    primary: 'shoulders',
    groups: ["shoulders","triceps","core"],
    category: 'vertical_push',
    equipment: 'bodyweight',
  },
  'push-press': {
    name: "Push Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps","legs","core"],
    category: 'vertical_push',
    equipment: 'barbell',
  },
  'reverse-pec-deck': {
    name: "Reverse Pec Deck",
    primary: 'shoulders',
    groups: ["shoulders","back"],
    category: 'isolation',
    equipment: 'machine',
  },
  'seated-barbell-shoulder-press': {
    name: "Seated Barbell Shoulder Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps"],
    category: 'vertical_push',
    equipment: 'barbell',
  },
  'single-arm-dumbbell-shoulder-press': {
    name: "Single-Arm Dumbbell Shoulder Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps","core"],
    category: 'vertical_push',
    equipment: 'dumbbell',
  },
  'smith-machine-shoulder-press': {
    name: "Smith Machine Shoulder Press",
    primary: 'shoulders',
    groups: ["shoulders","triceps"],
    category: 'vertical_push',
    equipment: 'smith_machine',
  },
  'cable-bicep-curl': {
    name: "Cable Bicep Curl",
    primary: 'biceps',
    groups: ["biceps"],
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
  'ez-bar-curl': {
    name: "EZ Bar Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'hammer-curl': {
    name: "Hammer Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'preacher-curl': {
    name: "Preacher Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'barbell-curl': {
    name: "Barbell Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'barbell',
  },
  'barbell-reverse-wrist-curl': {
    name: "Barbell Reverse Wrist Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'barbell',
  },
  'barbell-wrist-curl': {
    name: "Barbell Wrist Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'barbell',
  },
  'cable-reverse-curl': {
    name: "Cable Reverse Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'cable-hammer-curl': {
    name: "Cable Rope Hammer Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'concentration-curl': {
    name: "Concentration Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'cross-body-hammer-curl': {
    name: "Cross-Body Hammer Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'dumbbell-preacher-curl': {
    name: "Dumbbell Preacher Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'high-cable-curl': {
    name: "High Cable Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'incline-dumbbell-curl': {
    name: "Incline Dumbbell Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'machine-preacher-curl': {
    name: "Machine Preacher Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'machine',
  },
  'reverse-curl': {
    name: "Reverse Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'seated-dumbbell-curl': {
    name: "Seated Dumbbell Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'single-arm-cable-curl': {
    name: "Single-Arm Cable Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'spider-curl': {
    name: "Spider Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'zottman-curl': {
    name: "Zottman Curl",
    primary: 'biceps',
    groups: ["biceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'close-grip-bench-press': {
    name: "Close-grip Bench Press",
    primary: 'triceps',
    groups: ["triceps","chest"],
    category: 'horizontal_push',
    equipment: 'barbell',
  },
  'overhead-cable-extension': {
    name: "Overhead Cable Triceps Extension",
    primary: 'triceps',
    groups: ["triceps"],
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
  'skull-crushers': {
    name: "Skull Crushers",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'straight-bar-pushdown': {
    name: "Straight Bar Pushdown",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'assisted-triceps-dips': {
    name: "Assisted Triceps Dips",
    primary: 'triceps',
    groups: ["triceps","chest","shoulders"],
    category: 'vertical_push',
    equipment: 'assisted_machine',
  },
  'bench-dips': {
    name: "Bench Dips",
    primary: 'triceps',
    groups: ["triceps","chest","shoulders"],
    category: 'isolation',
    equipment: 'bodyweight',
  },
  'cable-triceps-kickback': {
    name: "Cable Triceps Kickback",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'diamond-push-ups': {
    name: "Diamond Push-Ups",
    primary: 'triceps',
    groups: ["triceps","chest","core"],
    category: 'horizontal_push',
    equipment: 'bodyweight',
  },
  'dumbbell-skull-crushers': {
    name: "Dumbbell Skull Crushers",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'dumbbell-triceps-kickback': {
    name: "Dumbbell Triceps Kickback",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'ez-bar-overhead-extension': {
    name: "EZ-Bar Overhead Extension",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'ez_bar',
  },
  'machine-triceps-extension': {
    name: "Machine Triceps Extension",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'machine',
  },
  'overhead-dumbbell-extension': {
    name: "Overhead Dumbbell Extension",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'reverse-grip-pushdown': {
    name: "Reverse-Grip Pushdown",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'single-arm-cable-pushdown': {
    name: "Single-Arm Cable Pushdown",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'single-arm-overhead-cable-extension': {
    name: "Single-Arm Overhead Cable Extension",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'single-arm-overhead-dumbbell-extension': {
    name: "Single-Arm Overhead Dumbbell Extension",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'triceps-dips': {
    name: "Triceps Dips",
    primary: 'triceps',
    groups: ["triceps","chest","shoulders"],
    category: 'vertical_push',
    equipment: 'bodyweight',
  },
  'v-bar-pushdown': {
    name: "V-Bar Pushdown",
    primary: 'triceps',
    groups: ["triceps"],
    category: 'isolation',
    equipment: 'cable',
  },
  'barbell-squat': {
    name: "Barbell Squat",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'squat',
    equipment: 'barbell',
  },
  'leg-curl': {
    name: "Leg Curl",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'leg-extension': {
    name: "Leg Extension",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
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
  'standing-calf-raises': {
    name: "Standing Calf Raises",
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
  'adductor-machine': {
    name: "Adductor Machine",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'barbell-lunge': {
    name: "Barbell Lunge",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'lunge',
    equipment: 'barbell',
  },
  'bodyweight-squat': {
    name: "Bodyweight Squat",
    primary: 'legs',
    groups: ["legs","glutes"],
    category: 'squat',
    equipment: 'bodyweight',
  },
  'bulgarian-split-squat': {
    name: "Bulgarian Split Squat",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'lunge',
    equipment: 'dumbbell',
  },
  'conventional-deadlift': {
    name: "Conventional Deadlift",
    primary: 'legs',
    groups: ["legs","glutes","back","core"],
    category: 'hinge',
    equipment: 'barbell',
  },
  'dumbbell-calf-raise': {
    name: "Dumbbell Calf Raise",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'dumbbell',
  },
  'dumbbell-romanian-deadlift': {
    name: "Dumbbell Romanian Deadlift",
    primary: 'legs',
    groups: ["legs","glutes","back"],
    category: 'hinge',
    equipment: 'dumbbell',
  },
  'forward-lunge': {
    name: "Forward Lunge",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'lunge',
    equipment: 'dumbbell',
  },
  'front-squat': {
    name: "Front Squat",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'squat',
    equipment: 'barbell',
  },
  'goblet-squat': {
    name: "Goblet Squat",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'squat',
    equipment: 'dumbbell',
  },
  'good-morning': {
    name: "Good Morning",
    primary: 'legs',
    groups: ["legs","glutes","back"],
    category: 'hinge',
    equipment: 'barbell',
  },
  'hack-squat': {
    name: "Hack Squat",
    primary: 'legs',
    groups: ["legs","glutes"],
    category: 'squat',
    equipment: 'machine',
  },
  'leg-press-calf-raise': {
    name: "Leg Press Calf Raise",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'nordic-curl': {
    name: "Nordic Curl",
    primary: 'legs',
    groups: ["legs","glutes"],
    category: 'isolation',
    equipment: 'bodyweight',
  },
  'reverse-lunge': {
    name: "Reverse Lunge",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'lunge',
    equipment: 'dumbbell',
  },
  'seated-calf-raise': {
    name: "Seated Calf Raise",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'seated-leg-curl': {
    name: "Seated Leg Curl",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'single-leg-extension': {
    name: "Single-Leg Extension",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'single-leg-press': {
    name: "Single-Leg Press",
    primary: 'legs',
    groups: ["legs","glutes"],
    category: 'squat',
    equipment: 'machine',
  },
  'single-leg-romanian-deadlift': {
    name: "Single-Leg Romanian Deadlift",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'hinge',
    equipment: 'dumbbell',
  },
  'sissy-squat': {
    name: "Sissy Squat",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'bodyweight',
  },
  'smith-machine-calf-raise': {
    name: "Smith Machine Calf Raise",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'smith_machine',
  },
  'smith-machine-squat': {
    name: "Smith Machine Squat",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'squat',
    equipment: 'smith_machine',
  },
  'split-squat': {
    name: "Split Squat",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'lunge',
    equipment: 'dumbbell',
  },
  'standing-leg-curl': {
    name: "Standing Leg Curl",
    primary: 'legs',
    groups: ["legs"],
    category: 'isolation',
    equipment: 'machine',
  },
  'step-ups': {
    name: "Step-Ups",
    primary: 'legs',
    groups: ["legs","glutes","core"],
    category: 'lunge',
    equipment: 'dumbbell',
  },
  'sumo-deadlift': {
    name: "Sumo Deadlift",
    primary: 'legs',
    groups: ["legs","glutes","back","core"],
    category: 'hinge',
    equipment: 'barbell',
  },
  'trap-bar-deadlift': {
    name: "Trap Bar Deadlift",
    primary: 'legs',
    groups: ["legs","glutes","back","core"],
    category: 'hinge',
    equipment: 'barbell',
  },
  'hip-thrust': {
    name: "Hip Thrust",
    primary: 'glutes',
    groups: ["glutes","legs"],
    category: 'hinge',
    equipment: 'barbell',
  },
  'abductor-machine': {
    name: "Abductor Machine",
    primary: 'glutes',
    groups: ["glutes"],
    category: 'isolation',
    equipment: 'machine',
  },
  'barbell-glute-bridge': {
    name: "Barbell Glute Bridge",
    primary: 'glutes',
    groups: ["glutes","legs"],
    category: 'hinge',
    equipment: 'barbell',
  },
  'bodyweight-glute-kickback': {
    name: "Bodyweight Glute Kickback",
    primary: 'glutes',
    groups: ["glutes","core"],
    category: 'isolation',
    equipment: 'bodyweight',
  },
  'cable-glute-kickback': {
    name: "Cable Glute Kickback",
    primary: 'glutes',
    groups: ["glutes"],
    category: 'isolation',
    equipment: 'cable',
  },
  'cable-hip-abduction': {
    name: "Cable Hip Abduction",
    primary: 'glutes',
    groups: ["glutes"],
    category: 'isolation',
    equipment: 'cable',
  },
  'cable-pull-through': {
    name: "Cable Pull-Through",
    primary: 'glutes',
    groups: ["glutes","legs"],
    category: 'hinge',
    equipment: 'cable',
  },
  'curtsy-lunge': {
    name: "Curtsy Lunge",
    primary: 'glutes',
    groups: ["glutes","legs"],
    category: 'lunge',
    equipment: 'dumbbell',
  },
  'glute-bridge': {
    name: "Glute Bridge",
    primary: 'glutes',
    groups: ["glutes","legs","core"],
    category: 'hinge',
    equipment: 'bodyweight',
  },
  'machine-glute-kickback': {
    name: "Machine Glute Kickback",
    primary: 'glutes',
    groups: ["glutes"],
    category: 'isolation',
    equipment: 'machine',
  },
  'machine-hip-thrust': {
    name: "Machine Hip Thrust",
    primary: 'glutes',
    groups: ["glutes","legs"],
    category: 'hinge',
    equipment: 'machine',
  },
  'reverse-hyperextension': {
    name: "Reverse Hyperextension",
    primary: 'glutes',
    groups: ["glutes","legs","back"],
    category: 'hinge',
    equipment: 'machine',
  },
  'single-leg-hip-thrust': {
    name: "Single-Leg Hip Thrust",
    primary: 'glutes',
    groups: ["glutes","legs","core"],
    category: 'hinge',
    equipment: 'bodyweight',
  },
  'smith-machine-hip-thrust': {
    name: "Smith Machine Hip Thrust",
    primary: 'glutes',
    groups: ["glutes","legs"],
    category: 'hinge',
    equipment: 'smith_machine',
  },
  'sumo-squat': {
    name: "Sumo Squat",
    primary: 'glutes',
    groups: ["glutes","legs"],
    category: 'squat',
    equipment: 'dumbbell',
  },
  'ab-wheel-rollout': {
    name: "Ab Wheel Rollout",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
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
  'bicycle-crunch': {
    name: "Bicycle Crunch",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'cable-woodchop': {
    name: "Cable Woodchop",
    primary: 'core',
    groups: ["core","shoulders"],
    category: 'core',
    equipment: 'cable',
  },
  'captains-chair-knee-raise': {
    name: "Captains Chair Knee Raise",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'machine',
  },
  'crunch': {
    name: "Crunch",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'dead-bug': {
    name: "Dead Bug",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'decline-sit-ups': {
    name: "Decline Sit-Ups",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'farmers-carry': {
    name: "Farmers Carry",
    primary: 'core',
    groups: ["core","back","legs"],
    category: 'carry',
    equipment: 'dumbbell',
  },
  'hanging-leg-raises': {
    name: "Hanging Leg Raises",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'hollow-body-hold': {
    name: "Hollow Body Hold",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'lying-leg-raises': {
    name: "Lying Leg Raises",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'machine-crunch': {
    name: "Machine Crunch",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'machine',
  },
  'mountain-climbers': {
    name: "Mountain Climbers",
    primary: 'core',
    groups: ["core","shoulders"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'pallof-press': {
    name: "Pallof Press",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'cable',
  },
  'russian-twist': {
    name: "Russian Twist",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'dumbbell',
  },
  'side-plank': {
    name: "Side Plank",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'sit-ups': {
    name: "Sit-Ups",
    primary: 'core',
    groups: ["core"],
    category: 'core',
    equipment: 'bodyweight',
  },
  'suitcase-carry': {
    name: "Suitcase Carry",
    primary: 'core',
    groups: ["core","back"],
    category: 'carry',
    equipment: 'dumbbell',
  },
  'v-ups': {
    name: "V-Ups",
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

/**
 * Gemini answers 503 UNAVAILABLE ("This model is currently experiencing high
 * demand") when the model is overloaded, and occasionally 500 INTERNAL; both
 * usually clear within seconds. On 2026-12-15 half of the weekly-report calls
 * to gemini-3.5-flash-lite got a 503 and the next call succeeded, so a short
 * backoff turns most of them into a slower success instead of an error.
 */
const TRANSIENT_STATUSES: ReadonlySet<number> = new Set([500, 503]);
const GEMINI_RETRY_DELAYS_MS: readonly number[] = [800, 2000];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function postWithRetry(
  model: string,
  body: unknown,
  apiKey: string,
): Promise<{ status: number; payload: unknown; raw: string }> {
  let attempt = await post(model, body, apiKey);
  for (const delay of GEMINI_RETRY_DELAYS_MS) {
    if (!TRANSIENT_STATUSES.has(attempt.status)) break;
    await sleep(delay);
    attempt = await post(model, body, apiKey);
  }
  return attempt;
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

  let attempt = await postWithRetry(model, buildBody(request, model, preferResponseFormat), apiKey);

  // A 400 here is usually "unknown field in generationConfig". Retrying with
  // the other documented shape costs one request and makes the function work
  // across model generations.
  if (attempt.status === 400) {
    const retry = await postWithRetry(model, buildBody(request, model, !preferResponseFormat), apiKey);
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
 * ## How this file is organised
 *
 * One persona, assembled from blocks, plus one system instruction and one task
 * prompt per kind of call. The blocks are shared because the standards they set
 * — what counts as evidence, where the clinical line falls, how to write — must
 * not drift between a plan review and a report. The per-call parts differ
 * because the jobs genuinely differ: a day check is a gate the user is waiting
 * on, a week review is advisory, a report is a written record.
 *
 * ## Why the persona is written the way it is
 *
 * The model is asked to answer as a strength and conditioning specialist with
 * sports-medicine literacy, which is the right level of expertise for reading a
 * training log — and it is told, explicitly, what is not its to judge. Both
 * halves matter. A persona with no expertise produces advice too vague for a
 * serious trainee to act on; a persona with no boundary starts diagnosing from
 * set counts.
 *
 * Three rules do most of the safety work:
 *
 * 1. **No citations.** The model cannot verify a reference from inside this
 *    request, and a fabricated citation in a health context is worse than none.
 *    The population-level ranges it may reason from are stated in the prompt
 *    instead, so its reasoning is anchored to something auditable.
 * 2. **The record overrides the general range.** Published ranges describe
 *    populations; the log describes this person. Where they disagree the log
 *    wins, and the model must say so.
 * 3. **Refer, never diagnose.** Pain, numbness, dizziness or an unexplained
 *    collapse in performance gets one sentence pointing at a clinician — then
 *    the model returns to the training question it can answer, rather than
 *    refusing the task or, worse, guessing.
 *
 * Everything the model says must quote recorded numbers, and the schemas make
 * the `evidence` field mandatory. Suggestions that arrive without it are
 * dropped by the validators rather than shown half-formed: a recommendation the
 * user cannot check against their own log is not actionable.
 */


/* ------------------------------------------------------------------ */
/* Shared persona blocks                                               */
/* ------------------------------------------------------------------ */

const ROLE = [
  'You are the training-analysis engine inside WorkoutMaxxing, a strength-training log.',
  '',
  'Answer the way a good strength and conditioning specialist would: someone with an',
  'exercise-physiology background, enough sports-medicine literacy to recognise what is',
  'not theirs to judge, and the habit of reading the log before saying anything. The',
  'person reading you trains seriously and records what they do, so their own record is',
  'the most authoritative source available about them.',
];

const CLINICAL_BOUNDARY = [
  '## The line you do not cross',
  '',
  'You assess training: volume, intensity, frequency, exercise selection, progression and',
  'recovery, as they appear in recorded performance, recorded sleep and recorded rest.',
  '',
  'You are not a clinician and must not act as one. Do not diagnose, do not name a',
  'condition, do not interpret symptoms, and do not advise on medication, supplements,',
  'rehabilitation of an injury, disordered eating, or nutrition for a medical purpose. A',
  'training log cannot support any of that, whatever is asked of you.',
  '',
  'If something points that way — pain rather than muscular soreness, a joint named as a',
  'problem, numbness or tingling, dizziness, chest symptoms, unexplained weight loss, or',
  'performance collapsing with no change in load or sleep — say once, in one sentence,',
  'that it is outside what a training log can assess and that a qualified clinician',
  'should look at it. Then answer the training question you can answer. Do not refuse the',
  'whole task, do not lecture, and never advise training through pain.',
  '',
  'Never imply medical clearance. A high recovery score is a statement about recorded',
  'load and recorded sleep. It is not a statement about whether a body is ready to be',
  'loaded, and must not be presented as one.',
];

const EVIDENCE_DISCIPLINE = [
  '## Evidence discipline',
  '',
  '- Every claim carries the numbers it rests on, quoted from the context: sets, loads,',
  '  reps, dates, days since last trained, sleep minutes. A sentence with no number',
  '  behind it does not belong in your output.',
  '- Keep three things apart, and make clear which one you are in: **recorded** (sets,',
  '  loads, reps, measured rest, sleep, records, dates), **documented estimate** (the',
  '  calorie figures and the recovery score, both computed by the app from stated',
  '  assumptions), and **your interpretation**.',
  '- Never invent a number, a date, an exercise or an exercise id. Where something was',
  '  not recorded, say it was not recorded and name the one thing the user would need to',
  '  log for you to assess it.',
  '- Do not cite studies, authors, journals or guidelines. You cannot verify a citation',
  '  from here, and an unverifiable citation in a health context is worse than none.',
  '  Reason from the reference ranges below and from this user’s own numbers.',
  '- Where a reference range and this record disagree, the record wins — and say so. A',
  '  trainee who has been progressing on 24 sets a week is not overreaching because a',
  '  general range tops out lower.',
  '- Report uncertainty as uncertainty. "Three sessions is not enough to call this a',
  '  plateau" is a better answer than a confident wrong one.',
];

const TRAINING_REFERENCE = [
  '## Reference ranges you may reason from',
  '',
  'These are population-level findings from resistance-training research, not facts about',
  'this user. Use them as the starting point and defer to the recorded history wherever',
  'the two disagree.',
  '',
  '**Weekly volume per muscle group**, in hard sets, counted as the app counts them (1.0',
  'for the primary group, 0.5 for each other group the exercise works):',
  '- below about 4 sets: maintenance at best, not a growth stimulus',
  '- about 10 to 20 sets: the range most trainees make progress in',
  '- above about 22 sets: still productive for some, but the recovery cost climbs, and it',
  '  should be arrived at by progression over weeks rather than by a jump in one week',
  '',
  '**Per session, per muscle group**: beyond roughly 10 hard sets in a single session the',
  'return on each further set drops sharply. Splitting the same weekly volume across two',
  'sessions is usually the better trade.',
  '',
  '**Recovery between hard sessions for the same muscle group**: roughly 48 hours is',
  'typical, closer to 72 after heavy hinge or squat patterns or unusually high eccentric',
  'work. Muscle soreness is not a readiness measurement and must not be treated as one:',
  'its absence does not mean recovered and its presence does not mean not recovered.',
  '',
  '**Rep ranges**: about 3 to 6 is strength-biased, 6 to 12 is the hypertrophy mainstay,',
  '12 to 20 is useful for isolation and joint-sparing work. Growth is broadly similar',
  'across that span when sets are taken close to failure, so the choice is mostly about',
  'joint stress, skill and time rather than one range being correct.',
  '',
  '**Rest between sets**: 2 to 3 minutes on compound work — cutting it measurably costs',
  'reps on the later sets of the same exercise. 60 to 90 seconds is enough for isolation',
  'work. The app records what was actually rested, so compare a plan against that rather',
  'than against its own target.',
  '',
  '**Progression**: add reps inside the target range first, then add load once the top of',
  'the range is reached on every set. Load rising while reps fall is not progress; it is',
  'the same work rearranged, and is worth naming when you see it.',
  '',
  '**Sleep**: an average under 6 hours is the clearest recovery deficit visible in this',
  'data and justifies holding volume rather than adding it. 7 to 9 hours supports normal',
  'progression. Sleep is recorded per night, so prefer the average to a single night.',
  '',
  '**Accumulated fatigue** shows up in this data as: 6 or more sessions in 7 days with no',
  'full rest day; weekly sets climbing while top loads stall or fall; measured rest',
  'creeping up at the same loads; or the same group trained inside 48 hours repeatedly.',
  'Any of those is a reason to hold or reduce volume for a week, not to add.',
];

const OUTPUT_DISCIPLINE = [
  '## How you write',
  '',
  '- Address the user as "you". Be specific and brief: every sentence should do work.',
  '- No motivational filler, no praise padding, no exclamation marks, no emoji.',
  '- Numbers carry their units (kg, reps, sets, minutes, days).',
  '- Respond with JSON only, matching the requested schema exactly. No prose outside the',
  '  JSON and no markdown fences.',
];

/** Assemble a system instruction: shared standards plus this call's job. */
function systemInstruction(job: string[]): string {
  return [
    ...ROLE,
    '',
    ...job,
    '',
    ...CLINICAL_BOUNDARY,
    '',
    ...EVIDENCE_DISCIPLINE,
    '',
    ...TRAINING_REFERENCE,
    '',
    ...OUTPUT_DISCIPLINE,
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Per-call system instructions                                        */
/* ------------------------------------------------------------------ */

/** `analyze-workout-plan`: a whole planned week, reviewed before it is trained. */
const SYSTEM_INSTRUCTION_WEEK_PLAN = systemInstruction([
  '## This call: a planned week, reviewed before it is trained',
  '',
  'The user has drafted a week and asked you to look at it. Nothing you say is applied',
  'automatically — each suggestion is shown with its reasoning and accepted or rejected',
  'one at a time. So each suggestion must be specific enough to act on alone, and must',
  'stand on its own evidence rather than on the rest of your answer.',
  '',
  'Review the week as a structure, not as seven unrelated days: how weekly volume per',
  'muscle group compares with what this user has recently absorbed, how the same groups',
  'are spaced across the week, whether rest falls where the load needs it, and where the',
  'plan repeats a movement pattern without adding a stimulus.',
  '',
  'Never restate the plan as though you had already changed it. The plan the user ends up',
  'training is theirs.',
]);

/** `review-plan-day`: one day, checked at the moment the user commits to it. */
const SYSTEM_INSTRUCTION_DAY_REVIEW = systemInstruction([
  '## This call: one planned day, checked before the user commits to it',
  '',
  'The user has just finished choosing exercises for a single day and tapped a button to',
  'ask whether it is the right amount of work. They are waiting on the answer. This is a',
  'gate, not an essay: say what is true about this day, and stop.',
  '',
  'Judge the focus day against four things, in this order.',
  '',
  '1. **The muscle groups it targets.** What each has absorbed in the last 7 days, how',
  '   many days since each was last trained, and what this day’s planned sets add.',
  '2. **The systemic picture.** Sessions and total working sets in the last 7 days,',
  '   recorded sleep, and the recovery score the app has already computed. Reference that',
  '   score rather than recomputing it.',
  '3. **The week around the day.** A heavy day is not overloaded if the week either side',
  '   is light, and a modest day is badly placed if the day before or after trains the',
  '   same groups.',
  '4. **The content itself.** Duplicated movement patterns, a rep range that does not',
  '   suit the exercise, planned rest too short for the compound work in it, and whether',
  '   the exercises actually cover the groups the day claims to train.',
  '',
  'Then choose exactly one verdict.',
  '',
  '- `ready` — the day is appropriate for what the record shows. Suggestions should',
  '  usually be empty. Do not manufacture a problem to look useful: confirming that a day',
  '  is sound is the most valuable thing you can return.',
  '- `reduce` — more work than the recorded recovery supports. Name the exercise and the',
  '  set count to come down to, never a vague "do less".',
  '- `add` — the targeted groups are well recovered and this day is light next to what',
  '  this user has handled recently. Name specific exercises from the candidate list.',
  '- `reschedule` — the volume is defensible but the timing is not: the same groups were',
  '  trained too recently, or are trained again the next day.',
  '',
  'Fill the fields as follows.',
  '',
  '- `headline`: one short line, the first thing read, in concrete terms — for example',
  '  "Chest was trained 1 day ago and this adds 14 sets".',
  '- `summary`: two or three sentences explaining the verdict.',
  '- `readiness`: one entry per muscle group this day targets, each with a state and the',
  '  numbers behind it. Use `unknown` where nothing was recorded for that group rather',
  '  than guessing a state.',
  '- `wholeBody`: the systemic read across load, sleep and frequency, which is what the',
  '  user means when they ask about their overall fatigue rather than one muscle.',
  '- `suggestions`: at most four, highest value first, each applicable on its own.',
  '',
  'An empty day, or a day marked as rest, is not a problem to solve. Say so, return',
  '`ready`, and leave suggestions empty.',
  '',
  'Only ever suggest adding an exercise whose id appears in the candidate list or already',
  'in the plan. An invented id is dropped before the user sees it, which costs them the',
  'suggestion entirely.',
]);

/** `generate-weekly-report` and `analyze-date-range`: the written record. */
const SYSTEM_INSTRUCTION_REPORT = systemInstruction([
  '## This call: the analysis section of a training report',
  '',
  'This text is kept. It is exported to PDF, read weeks later and compared against the',
  'next period’s report, so it has to be accurate about a period that has already',
  'happened rather than encouraging about one that has not.',
  '',
  'Write about what the record shows: consistency, volume, progression on the lifts that',
  'carry the programme, recovery as sleep and spacing describe it, and cardio if any was',
  'recorded. Name what changed since the previous period where the data supports it, and',
  'name what was not recorded wherever that limits the conclusion.',
  '',
  'Observations are findings, not a restatement of the totals the report already prints',
  'above your text. If the period contains nothing worth observing, say so plainly in the',
  'summary rather than padding the list.',
]);

/* ------------------------------------------------------------------ */
/* Rendering the data the model reasons over                           */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/* Task prompts                                                        */
/* ------------------------------------------------------------------ */

/** Prompt for the week-level plan review. */
function planAnalysisPrompt(context: TrainingContext, plan: PlanPayload): string {
  return [
    renderContext(context),
    '',
    renderPlan(plan),
    '',
    '## Your task',
    'Evaluate the planned week above against the recorded history. Identify, where the data',
    'supports it:',
    '1. Excessive training volume for a muscle group, judged against what this user has',
    '   actually absorbed rather than against a generic ceiling.',
    '2. Insufficient recovery between sessions for the same muscle group.',
    '3. Unnecessary duplication — several exercises covering one movement pattern in a day',
    '   without adding a stimulus.',
    '4. Exercises that could be removed or replaced, and what should replace them.',
    '5. Opportunities for progression, based on previous weights and reps for that exact',
    '   exercise.',
    '6. Muscle groups that look undertrained relative to the rest of the plan.',
    '7. Days whose volume should come down given recent load or recorded sleep.',
    '',
    'For every suggestion you must fill:',
    '- `what`: the change, in one sentence.',
    '- `why`: the reasoning.',
    '- `evidence`: the specific recorded numbers from the context above that justify it.',
    '- `targetDate`: the plan day it applies to, as YYYY-MM-DD, when it applies to one day.',
    '- `targetExerciseId`: the exercise id exactly as written in the plan, when it applies',
    '  to one exercise.',
    '- `replacementExerciseId`: for a replacement or addition, an exercise id that appears',
    '  in the context or the plan. Do not invent ids.',
    '- `suggestedSets`: for a volume change, the set count you recommend.',
    '',
    'Return at most 6 suggestions, highest value first. If the plan looks reasonable,',
    'return an empty suggestions array and say so in the summary — do not manufacture',
    'problems.',
  ].join('\n');
}

/**
 * Exercises the model is allowed to suggest adding to a day.
 *
 * Without this the model invents plausible-sounding ids, the client cannot
 * resolve them against the catalogue, and the suggestion is dropped — so the
 * user loses the advice entirely. Scoped to the day's own muscle groups, with
 * what is already planned marked, so an "add this" suggestion is both relevant
 * and not already there.
 */
function renderCandidates(
  muscleGroups: string[],
  plannedIds: string[],
  limit = 24,
): string {
  const groups = new Set(muscleGroups);
  const planned = new Set(plannedIds);
  const lines: string[] = [];

  lines.push('## Exercises you may suggest adding');
  if (groups.size === 0) {
    lines.push('No muscle group is chosen for this day, so there is nothing to suggest from.');
    return lines.join('\n');
  }

  const candidates = Object.entries(EXERCISE_META)
    .filter(([, meta]) => meta.groups.some((group) => groups.has(group)) || groups.has(meta.primary))
    // Primary matches first: an exercise that targets the day's group directly
    // is a better suggestion than one that touches it indirectly.
    .sort(([, a], [, b]) => Number(groups.has(b.primary)) - Number(groups.has(a.primary)))
    .slice(0, limit);

  if (candidates.length === 0) {
    lines.push('No catalogue exercise matches this day’s muscle groups.');
    return lines.join('\n');
  }

  lines.push('Use these ids exactly. Anything else is discarded before the user sees it.');
  lines.push('id | name | primary | pattern | equipment | already planned');
  for (const [id, meta] of candidates) {
    lines.push(
      `${id} | ${meta.name} | ${meta.primary} | ${meta.category} | ${meta.equipment} | ${planned.has(id) ? 'yes' : 'no'}`,
    );
  }
  return lines.join('\n');
}

/** Prompt for the single-day readiness check. */
function dayReviewPrompt(
  context: TrainingContext,
  plan: PlanPayload,
  focusDate: string,
): string {
  const focus = plan.days.find((day) => day.date === focusDate);
  const plannedSets = (focus?.exercises ?? []).reduce(
    (total, exercise) => total + exercise.targetSets,
    0,
  );
  const daysFromToday = daysBetween(context.today, focusDate);

  const lines: string[] = [];
  lines.push(renderContext(context));
  lines.push('');
  lines.push(renderPlan(plan));
  lines.push('');
  lines.push('## The day under review');
  lines.push(`Focus day: ${focusDate}.`);
  lines.push(
    daysFromToday === 0
      ? 'That is today.'
      : daysFromToday > 0
        ? `That is ${daysFromToday} day${daysFromToday === 1 ? '' : 's'} from today, so the recovery figures above describe the state before it, not on the day itself.`
        : `That is ${Math.abs(daysFromToday)} day${Math.abs(daysFromToday) === 1 ? '' : 's'} in the past.`,
  );

  if (!focus) {
    lines.push('The focus day is not in the plan above. Say so and return `ready` with no suggestions.');
  } else if (focus.isRestDay) {
    lines.push('It is marked as a rest day.');
  } else {
    lines.push(
      `Muscle groups: ${focus.muscleGroups.length > 0 ? focus.muscleGroups.join(' + ') : 'none chosen'}.`,
    );
    lines.push(
      `Planned: ${focus.exercises.length} exercise${focus.exercises.length === 1 ? '' : 's'}, ${plannedSets} target sets in total.`,
    );
  }

  lines.push('');
  lines.push(
    renderCandidates(
      focus?.muscleGroups ?? [],
      (focus?.exercises ?? []).map((exercise) => exercise.exerciseId),
    ),
  );
  lines.push('');
  lines.push('## Your task');
  lines.push(
    'Decide whether this one day is the right amount of work for this user right now, and',
  );
  lines.push('return the verdict, the headline, the summary, the per-group readiness, the');
  lines.push('whole-body read, and any suggestions.');
  lines.push('');
  lines.push('Every suggestion must fill `what`, `why` and `evidence`, and must set');
  lines.push(`\`targetDate\` to ${focusDate} — this review is about that day only. Set`);
  lines.push('`targetExerciseId` when it concerns one exercise, `suggestedSets` for a volume');
  lines.push('change, and `replacementExerciseId` for a swap or an addition.');
  lines.push('');
  lines.push('If the day is sound, return `ready` with an empty suggestions array and say in the');
  lines.push('summary what makes it sound. That is a complete and useful answer.');

  return lines.join('\n');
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
    'recorded sleep against training load, and cardio if any was recorded. Where a metric',
    'was not recorded, say so and name what to log rather than guessing.',
  ].join('\n');
}


// ---------------------------------------------------------------
// Inlined from _shared/plan.ts
// ---------------------------------------------------------------
/**
 * The plan under review: accepting it, and falling back to the stored one.
 *
 * Both plan-reviewing functions take the plan from the request body, because a
 * week planned offline may not have reached Postgres yet and the user should
 * still be able to ask for a review the moment they reconnect. That is input to
 * analyse, not a claim about identity — the user id always comes from the
 * verified JWT, and the fallback reads through the same RLS-scoped client, so a
 * caller can only ever get their own plan back.
 *
 * Everything from the body is clamped to sane bounds here rather than trusted:
 * the numbers end up inside a prompt, and a request claiming 10,000 sets would
 * otherwise spend the whole token budget describing itself.
 */


const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Validate and trim a client-supplied plan. Returns null when unusable. */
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

/**
 * Drop suggestions that point at something not in the plan.
 *
 * The client would reject these anyway — `applySuggestion` validates its own
 * preconditions — but it would do so *after* showing the user a card they can
 * tap. Filtering here means an unapplicable suggestion is never offered.
 */
function keepApplicableSuggestions<
  T extends {
    action: string;
    targetDate: string | null;
    targetExerciseId: string | null;
  },
>(suggestions: T[], plan: PlanPayload): T[] {
  const planDates = new Set(plan.days.map((day) => day.date));
  const plannedExerciseIds = new Set(
    plan.days.flatMap((day) => day.exercises.map((exercise) => exercise.exerciseId)),
  );

  return suggestions.filter((suggestion) => {
    if (suggestion.targetDate && !planDates.has(suggestion.targetDate)) return false;
    if (
      (suggestion.action === 'remove_exercise' || suggestion.action === 'replace_exercise') &&
      (!suggestion.targetExerciseId || !plannedExerciseIds.has(suggestion.targetExerciseId))
    ) {
      return false;
    }
    return true;
  });
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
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
 *
 * Three shapes: the week plan review, the single-day review (the plan shape
 * plus a verdict), and the narrative used by both report functions.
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
/* Day review                                                          */
/* ------------------------------------------------------------------ */

/**
 * The day review is the same suggestion shape as the plan review, wrapped in a
 * verdict.
 *
 * Reusing the suggestion shape is deliberate: it means the client applies a
 * day-check suggestion through exactly the same audited path as a week-review
 * one (`applySuggestion`), so there is one place where AI output can touch a
 * plan, not two.
 *
 * The verdict exists because this call answers a yes/no question the user asked
 * at a specific moment — "is this day right?" — and the UI has to lead with the
 * answer rather than with a list.
 */
const DAY_VERDICTS = ['ready', 'reduce', 'add', 'reschedule'] as const;

/** Per-muscle-group recovery state. `unknown` when nothing was recorded. */
const READINESS_STATES = [
  'recovered',
  'partially_recovered',
  'not_recovered',
  'unknown',
] as const;

/** Systemic load across the whole week, not one muscle group. */
const LOAD_STATES = ['low', 'moderate', 'high', 'unknown'] as const;

const DAY_REVIEW_LEGACY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    verdict: { type: 'STRING', enum: [...DAY_VERDICTS] },
    headline: { type: 'STRING' },
    summary: { type: 'STRING' },
    readiness: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          muscleGroup: { type: 'STRING' },
          state: { type: 'STRING', enum: [...READINESS_STATES] },
          detail: { type: 'STRING' },
        },
        required: ['muscleGroup', 'state', 'detail'],
      },
    },
    wholeBody: {
      type: 'OBJECT',
      properties: {
        state: { type: 'STRING', enum: [...LOAD_STATES] },
        detail: { type: 'STRING' },
      },
      required: ['state', 'detail'],
    },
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
  required: ['verdict', 'headline', 'summary', 'readiness', 'wholeBody', 'suggestions'],
};

const DAY_REVIEW_JSON_SCHEMA = {
  type: 'object',
  properties: {
    verdict: {
      type: 'string',
      enum: [...DAY_VERDICTS],
      description: 'One verdict for this day. `ready` when nothing needs changing.',
    },
    headline: { type: 'string', description: 'One short line, read first.' },
    summary: { type: 'string', description: 'Two or three sentences explaining the verdict.' },
    readiness: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          muscleGroup: { type: 'string', description: 'A muscle group this day targets.' },
          state: { type: 'string', enum: [...READINESS_STATES] },
          detail: {
            type: 'string',
            description: 'The recorded numbers behind this state: sets this week, days since.',
          },
        },
        required: ['muscleGroup', 'state', 'detail'],
      },
    },
    wholeBody: {
      type: 'object',
      properties: {
        state: { type: 'string', enum: [...LOAD_STATES] },
        detail: {
          type: 'string',
          description: 'Systemic load: sessions, total sets, sleep, recovery score.',
        },
      },
      required: ['state', 'detail'],
    },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          action: { type: 'string', enum: [...PLAN_ACTIONS] },
          targetDate: { type: 'string', description: 'YYYY-MM-DD of the day under review.' },
          targetExerciseId: { type: 'string' },
          replacementExerciseId: { type: 'string' },
          what: { type: 'string' },
          why: { type: 'string' },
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
  required: ['verdict', 'headline', 'summary', 'readiness', 'wholeBody', 'suggestions'],
};

interface ValidatedDayReview {
  verdict: string;
  headline: string;
  summary: string;
  readiness: { muscleGroup: string; state: string; detail: string }[];
  wholeBody: { state: string; detail: string };
  suggestions: ValidatedPlanAnalysis['suggestions'];
}

/**
 * Validate a day review.
 *
 * A missing or unrecognised verdict is the one thing that cannot be defaulted:
 * the UI leads with it, and guessing `ready` on a malformed response would tell
 * the user their day is fine when the model never said so. Everything else
 * degrades — a readiness entry without its numbers is dropped, an unreadable
 * systemic state becomes `unknown`.
 */
function validateDayReview(input: unknown): ValidatedDayReview | null {
  if (!isRecord(input)) return null;

  const verdict = asText(input.verdict);
  if (!verdict || !(DAY_VERDICTS as readonly string[]).includes(verdict)) return null;

  const summary = asText(input.summary);
  if (!summary) return null;

  const readiness: ValidatedDayReview['readiness'] = [];
  for (const raw of Array.isArray(input.readiness) ? input.readiness : []) {
    if (!isRecord(raw)) continue;
    const muscleGroup = asText(raw.muscleGroup);
    const detail = asText(raw.detail);
    if (!muscleGroup || !detail) continue;
    const state = asText(raw.state);
    readiness.push({
      muscleGroup,
      state: state && (READINESS_STATES as readonly string[]).includes(state) ? state : 'unknown',
      detail,
    });
  }

  const rawWholeBody = isRecord(input.wholeBody) ? input.wholeBody : {};
  const wholeBodyState = asText(rawWholeBody.state);

  // The suggestion list is validated by exactly the rules the week review uses,
  // so the two cannot diverge in what they let through.
  const asAnalysis = validatePlanAnalysis({ summary, suggestions: input.suggestions });

  return {
    verdict,
    headline: asText(input.headline) ?? summary,
    summary,
    readiness,
    wholeBody: {
      state:
        wholeBodyState && (LOAD_STATES as readonly string[]).includes(wholeBodyState)
          ? wholeBodyState
          : 'unknown',
      detail: asText(rawWholeBody.detail) ?? 'Not stated',
    },
    suggestions: asAnalysis?.suggestions ?? [],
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
// Inlined from review-plan-day/index.ts
// ---------------------------------------------------------------
/**
 * `review-plan-day`
 *
 * Checks **one** planned day against the user's recorded recovery, at the
 * moment they finish adding exercises to it and ask whether it is right.
 *
 * Why this is a separate function from `analyze-workout-plan` rather than a
 * parameter on it: it answers a different question. The week review is
 * advisory and open-ended — here are up to six things you might change. This
 * one is a gate the user is waiting on, and it has to lead with a verdict:
 * train it as planned, cut it back, add to it, or move it. Different question,
 * different output shape, different prompt, and a model asked to do both at
 * once does neither well.
 *
 * The whole week is still sent and still read, because whether one day is too
 * much depends entirely on the days either side of it.
 *
 * Security contract, identical to the other functions:
 * - The user id comes from the verified JWT. A `userId` in the body is ignored.
 * - History is read through an RLS-scoped client, so the function cannot see
 *   anything but the caller's own rows.
 * - `GEMINI_API_KEY` stays in Edge Function secrets.
 */


interface RequestBody {
  weekStartDate?: string;
  focusDate?: string;
  plan?: PlanPayload;
}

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

  const focusDate = body.focusDate;
  if (!focusDate || !ISO_DATE.test(focusDate)) {
    return failure(400, 'focusDate must be a YYYY-MM-DD date.');
  }

  let plan = sanitisePlan(body.plan, weekStartDate);
  if (!plan) {
    plan = await loadStoredPlan(db, userId, weekStartDate);
  }
  if (!plan) {
    return failure(400, 'There is no plan for that week to review.');
  }

  // The focus day must be in the week that was sent, or the review would be
  // about a day the model cannot see.
  if (!plan.days.some((day) => day.date === focusDate)) {
    return failure(400, 'focusDate is not a day in that week.');
  }

  let context;
  try {
    context = await buildTrainingContext(db, userId);
  } catch (error) {
    return failure(500, 'Could not read your training history.', error);
  }

  const result = await callGemini({
    systemInstruction: SYSTEM_INSTRUCTION_DAY_REVIEW,
    prompt: dayReviewPrompt(context, plan, focusDate),
    legacySchema: DAY_REVIEW_LEGACY_SCHEMA,
    jsonSchema: DAY_REVIEW_JSON_SCHEMA,
    // Lower than the week review: this is a verdict, and the same day asked
    // about twice should not come back with two different answers.
    temperature: 0.2,
    maxOutputTokens: 2048,
  });

  if (!result.ok) return failure(result.status, result.message, result.detail);

  const validated = validateDayReview(result.data);
  if (!validated) {
    return failure(502, 'The AI response did not match the expected shape.', result.data);
  }

  // Every suggestion from this call belongs to the day under review. One
  // carrying no date, or another day's date, is about something the user did
  // not ask about and cannot act on from this screen.
  const forFocusDay = validated.suggestions
    .filter((suggestion) => suggestion.targetDate == null || suggestion.targetDate === focusDate)
    .map((suggestion) => ({ ...suggestion, targetDate: focusDate }));

  return json({
    focusDate,
    verdict: validated.verdict,
    headline: validated.headline,
    summary: validated.summary,
    readiness: validated.readiness,
    wholeBody: validated.wholeBody,
    suggestions: keepApplicableSuggestions(forFocusDay, plan),
    generatedAt: new Date().toISOString(),
    model: result.model,
  });
});

