/**
 * Workout execution repository: sessions, exercises, sets and personal records.
 *
 * This is the reliability-critical path. `logSet` writes the set, its PR rows
 * and all of their outbox entries inside a single exclusive transaction, so
 * either the whole set is recorded and queued, or none of it is. There is no
 * state in which a user sees a logged set that will never sync.
 */

import type {
  CompletionStatus,
  Exercise,
  ExerciseHistoryEntry,
  ISODateTime,
  LocalDate,
  PRDetection,
  PersonalRecord,
  SessionTotals,
  UUID,
  WorkoutExercise,
  WorkoutSession,
  WorkoutSet,
} from '@/types';
import { all, first, toBool, transaction } from '../sqlite/db';
import { deleteRecord, saveRecord } from '../sync/records';
import { newId } from '@/utils/id';
import { todayLocalDate } from '@/utils/date';
import { buildPRHistory, detectPRs, estimate1RM } from '@/utils/pr';
import { effectiveLoadKg } from '@/utils/volume';
import { estimateStrengthSetCalories } from '@/utils/calories';
import { exerciseOrFallback } from '@/data/exerciseCatalog';

/* ------------------------------------------------------------------ */
/* Row mapping                                                         */
/* ------------------------------------------------------------------ */

interface SessionRow {
  id: string;
  user_id: string;
  workout_date: string;
  started_at: string;
  completed_at: string | null;
  completion_status: string;
  plan_day_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

interface WExerciseRow {
  id: string;
  session_id: string;
  user_id: string;
  exercise_id: string;
  exercise_name_snapshot: string;
  sort_order: number;
  target_sets: number | null;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_rest_seconds: number | null;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

interface SetRow {
  id: string;
  user_id: string;
  workout_exercise_id: string;
  exercise_id: string;
  session_id: string;
  workout_date: string;
  set_number: number;
  weight_kg: number;
  effective_load_kg: number;
  reps: number;
  duration_seconds: number;
  rest_before_seconds: number | null;
  estimated_calories: number;
  is_pr: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

interface PRRow {
  id: string;
  user_id: string;
  exercise_id: string;
  exercise_name_snapshot: string;
  kind: string;
  source_set_id: string;
  weight_kg: number;
  reps: number;
  value: number;
  previous_value: number | null;
  achieved_at: string;
  workout_date: string;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

const mapSession = (row: SessionRow): WorkoutSession => ({
  id: row.id,
  user_id: row.user_id,
  workout_date: row.workout_date,
  started_at: row.started_at,
  completed_at: row.completed_at,
  completion_status: row.completion_status as CompletionStatus,
  plan_day_id: row.plan_day_id,
  notes: row.notes,
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as WorkoutSession['sync_state'],
  deleted_at: row.deleted_at,
});

const mapExercise = (row: WExerciseRow): WorkoutExercise => ({
  id: row.id,
  session_id: row.session_id,
  user_id: row.user_id,
  exercise_id: row.exercise_id,
  exercise_name_snapshot: row.exercise_name_snapshot,
  sort_order: row.sort_order,
  target_sets: row.target_sets,
  target_reps_min: row.target_reps_min,
  target_reps_max: row.target_reps_max,
  target_rest_seconds: row.target_rest_seconds,
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as WorkoutExercise['sync_state'],
  deleted_at: row.deleted_at,
});

const mapSet = (row: SetRow): WorkoutSet => ({
  id: row.id,
  user_id: row.user_id,
  workout_exercise_id: row.workout_exercise_id,
  exercise_id: row.exercise_id,
  session_id: row.session_id,
  workout_date: row.workout_date,
  set_number: row.set_number,
  weight_kg: row.weight_kg,
  reps: row.reps,
  duration_seconds: row.duration_seconds,
  rest_before_seconds: row.rest_before_seconds,
  estimated_calories: row.estimated_calories,
  is_pr: toBool(row.is_pr),
  notes: row.notes,
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as WorkoutSet['sync_state'],
  deleted_at: row.deleted_at,
});

const mapPR = (row: PRRow): PersonalRecord => ({
  id: row.id,
  user_id: row.user_id,
  exercise_id: row.exercise_id,
  exercise_name_snapshot: row.exercise_name_snapshot,
  kind: row.kind as PersonalRecord['kind'],
  source_set_id: row.source_set_id,
  weight_kg: row.weight_kg,
  reps: row.reps,
  value: row.value,
  previous_value: row.previous_value,
  achieved_at: row.achieved_at,
  workout_date: row.workout_date,
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as PersonalRecord['sync_state'],
  deleted_at: row.deleted_at,
});

/* ------------------------------------------------------------------ */
/* Session reads                                                       */
/* ------------------------------------------------------------------ */

export async function getSession(sessionId: UUID): Promise<WorkoutSession | null> {
  const row = await first<SessionRow>(
    'SELECT * FROM workout_sessions WHERE id = ? AND deleted_at IS NULL',
    [sessionId],
  );
  return row ? mapSession(row) : null;
}

export async function getSessionForDate(
  userId: UUID,
  date: LocalDate,
): Promise<WorkoutSession | null> {
  const row = await first<SessionRow>(
    `SELECT * FROM workout_sessions
      WHERE user_id = ? AND workout_date = ? AND deleted_at IS NULL
        AND completion_status != 'abandoned'
      ORDER BY started_at DESC LIMIT 1`,
    [userId, date],
  );
  return row ? mapSession(row) : null;
}

/** The session the user is currently in the middle of, if any. */
export async function getActiveSession(userId: UUID): Promise<WorkoutSession | null> {
  const row = await first<SessionRow>(
    `SELECT * FROM workout_sessions
      WHERE user_id = ? AND completion_status = 'in_progress' AND deleted_at IS NULL
      ORDER BY started_at DESC LIMIT 1`,
    [userId],
  );
  return row ? mapSession(row) : null;
}

export async function getRecentSessions(userId: UUID, limit = 20): Promise<WorkoutSession[]> {
  const rows = await all<SessionRow>(
    `SELECT * FROM workout_sessions
      WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY workout_date DESC, started_at DESC LIMIT ?`,
    [userId, limit],
  );
  return rows.map(mapSession);
}

export async function getSessionsInRange(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<WorkoutSession[]> {
  const rows = await all<SessionRow>(
    `SELECT * FROM workout_sessions
      WHERE user_id = ? AND deleted_at IS NULL
        AND workout_date BETWEEN ? AND ?
      ORDER BY workout_date ASC, started_at ASC`,
    [userId, start, end],
  );
  return rows.map(mapSession);
}

export async function getSessionExercises(sessionId: UUID): Promise<WorkoutExercise[]> {
  const rows = await all<WExerciseRow>(
    `SELECT * FROM workout_exercises
      WHERE session_id = ? AND deleted_at IS NULL
      ORDER BY sort_order ASC, created_at ASC`,
    [sessionId],
  );
  return rows.map(mapExercise);
}

export async function getWorkoutExercise(id: UUID): Promise<WorkoutExercise | null> {
  const row = await first<WExerciseRow>(
    'SELECT * FROM workout_exercises WHERE id = ? AND deleted_at IS NULL',
    [id],
  );
  return row ? mapExercise(row) : null;
}

export async function getSetsForExercise(workoutExerciseId: UUID): Promise<WorkoutSet[]> {
  const rows = await all<SetRow>(
    `SELECT * FROM workout_sets
      WHERE workout_exercise_id = ? AND deleted_at IS NULL
      ORDER BY set_number ASC`,
    [workoutExerciseId],
  );
  return rows.map(mapSet);
}

export async function getSetsForSession(sessionId: UUID): Promise<WorkoutSet[]> {
  const rows = await all<SetRow>(
    `SELECT * FROM workout_sets
      WHERE session_id = ? AND deleted_at IS NULL
      ORDER BY created_at ASC`,
    [sessionId],
  );
  return rows.map(mapSet);
}

export async function countSetsForSession(sessionId: UUID): Promise<number> {
  const row = await first<{ count: number }>(
    'SELECT COUNT(*) as count FROM workout_sets WHERE session_id = ? AND deleted_at IS NULL',
    [sessionId],
  );
  return row?.count ?? 0;
}

/* ------------------------------------------------------------------ */
/* Session writes                                                      */
/* ------------------------------------------------------------------ */

export interface StartSessionInput {
  userId: UUID;
  date?: LocalDate;
  planDayId?: UUID | null;
  /** Exercises to seed the session with, in order. */
  exercises: {
    exercise: Exercise;
    targetSets?: number | null;
    targetRepsMin?: number | null;
    targetRepsMax?: number | null;
    targetRestSeconds?: number | null;
  }[];
}

/**
 * Start a session, or return the one already open for that date.
 *
 * Re-entering today's workout must never create a second session, otherwise a
 * day's sets would be split across two records.
 */
export async function startSession(input: StartSessionInput): Promise<WorkoutSession> {
  const date = input.date ?? todayLocalDate();
  const existing = await getSessionForDate(input.userId, date);
  if (existing && existing.completion_status === 'in_progress') {
    await syncSessionExercises(existing, input.exercises);
    return existing;
  }
  if (existing && existing.completion_status === 'completed') return existing;

  const now: ISODateTime = new Date().toISOString();
  const session: WorkoutSession = {
    id: newId(),
    user_id: input.userId,
    workout_date: date,
    started_at: now,
    completed_at: null,
    completion_status: 'in_progress',
    plan_day_id: input.planDayId ?? null,
    notes: null,
    created_at: now,
    updated_at: now,
    sync_state: 'pending',
    deleted_at: null,
  };

  await transaction(async (txn) => {
    await saveRecord('workout_sessions', { ...session }, { txn });
    for (let index = 0; index < input.exercises.length; index += 1) {
      const entry = input.exercises[index];
      if (!entry) continue;
      await saveRecord(
        'workout_exercises',
        buildExerciseRow(session, entry, index, now),
        { txn },
      );
    }
  });

  return session;
}

/**
 * Add any planned exercise that is not yet attached to an in-progress session.
 * Covers the case where the user edits the plan after starting the workout.
 */
async function syncSessionExercises(
  session: WorkoutSession,
  entries: StartSessionInput['exercises'],
): Promise<void> {
  if (entries.length === 0) return;
  const existing = await getSessionExercises(session.id);
  const present = new Set(existing.map((entry) => entry.exercise_id));
  const missing = entries.filter((entry) => !present.has(entry.exercise.id));
  if (missing.length === 0) return;

  const now = new Date().toISOString();
  await transaction(async (txn) => {
    for (let index = 0; index < missing.length; index += 1) {
      const entry = missing[index];
      if (!entry) continue;
      await saveRecord(
        'workout_exercises',
        buildExerciseRow(session, entry, existing.length + index, now),
        { txn },
      );
    }
  });
}

function buildExerciseRow(
  session: WorkoutSession,
  entry: StartSessionInput['exercises'][number],
  index: number,
  now: ISODateTime,
): Record<string, unknown> {
  return {
    id: newId(),
    session_id: session.id,
    user_id: session.user_id,
    exercise_id: entry.exercise.id,
    exercise_name_snapshot: entry.exercise.name,
    sort_order: index,
    target_sets: entry.targetSets ?? null,
    target_reps_min: entry.targetRepsMin ?? null,
    target_reps_max: entry.targetRepsMax ?? null,
    target_rest_seconds: entry.targetRestSeconds ?? null,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
}

export async function addExerciseToSession(
  session: WorkoutSession,
  exercise: Exercise,
): Promise<WorkoutExercise> {
  const existing = await getSessionExercises(session.id);
  const now = new Date().toISOString();
  const row = buildExerciseRow(session, { exercise }, existing.length, now);
  await saveRecord('workout_exercises', row);
  const created = await getWorkoutExercise(String(row.id));
  if (!created) throw new Error('Exercise could not be added to the session.');
  return created;
}

/**
 * Remove an exercise from a session. Refuses once sets exist: a logged set is
 * a historical fact, and deleting the exercise would orphan it.
 */
export async function removeExerciseFromSession(
  workoutExerciseId: UUID,
): Promise<{ ok: boolean; reason?: string }> {
  const sets = await getSetsForExercise(workoutExerciseId);
  if (sets.length > 0) {
    return { ok: false, reason: 'This exercise already has logged sets.' };
  }
  await deleteRecord('workout_exercises', workoutExerciseId);
  return { ok: true };
}

export async function finishSession(
  sessionId: UUID,
  status: Extract<CompletionStatus, 'completed' | 'abandoned'> = 'completed',
): Promise<WorkoutSession | null> {
  const session = await getSession(sessionId);
  if (!session) return null;
  const now = new Date().toISOString();
  const next: WorkoutSession = {
    ...session,
    completed_at: now,
    completion_status: status,
    updated_at: now,
    sync_state: 'pending',
  };
  await saveRecord('workout_sessions', { ...next });
  return next;
}

export async function setSessionNotes(
  sessionId: UUID,
  notes: string | null,
): Promise<void> {
  const session = await getSession(sessionId);
  if (!session) return;
  await saveRecord('workout_sessions', {
    ...session,
    notes,
    updated_at: new Date().toISOString(),
  });
}

/* ------------------------------------------------------------------ */
/* Set logging                                                         */
/* ------------------------------------------------------------------ */

export interface LogSetInput {
  userId: UUID;
  workoutExercise: WorkoutExercise;
  session: WorkoutSession;
  weightKg: number;
  reps: number;
  /** Measured rest taken before this set, from the rest timer. */
  restBeforeSeconds?: number | null;
  /** Measured time under load, when the UI captured it. */
  durationSeconds?: number | null;
  notes?: string | null;
  /** Latest recorded body weight, for load and calorie maths. */
  bodyWeightKg: number | null;
}

export interface LogSetResult {
  set: WorkoutSet;
  /** Records this set beat. Empty when nothing was beaten. */
  prs: PRDetection[];
  /** The persisted PR rows, in the same order as `prs`. */
  records: PersonalRecord[];
  estimatedCalories: number;
}

/**
 * Log one set.
 *
 * Order of operations matters: PR history is read *before* the new set is
 * written, so the set cannot beat itself.
 */
export async function logSet(input: LogSetInput): Promise<LogSetResult> {
  const exercise = exerciseOrFallback(
    input.workoutExercise.exercise_id,
    input.workoutExercise.exercise_name_snapshot,
  );
  const bodyWeight = input.bodyWeightKg ?? 0;

  const priorSets = await all<{ weight_kg: number; reps: number }>(
    `SELECT weight_kg, reps FROM workout_sets
      WHERE user_id = ? AND exercise_id = ? AND deleted_at IS NULL`,
    [input.userId, exercise.id],
  );
  const history = buildPRHistory(priorSets);

  const nextSetNumber =
    ((await first<{ max_number: number | null }>(
      'SELECT MAX(set_number) as max_number FROM workout_sets WHERE workout_exercise_id = ? AND deleted_at IS NULL',
      [input.workoutExercise.id],
    ))?.max_number ?? 0) + 1;

  const estimate = estimateStrengthSetCalories({
    exercise,
    reps: input.reps,
    bodyWeightKg: bodyWeight,
    measuredSeconds: input.durationSeconds,
  });

  const detections = detectPRs(
    { weight_kg: input.weightKg, reps: input.reps, exercise_name: exercise.name },
    history,
  );

  const now: ISODateTime = new Date().toISOString();
  const set: WorkoutSet = {
    id: newId(),
    user_id: input.userId,
    workout_exercise_id: input.workoutExercise.id,
    exercise_id: exercise.id,
    session_id: input.session.id,
    workout_date: input.session.workout_date,
    set_number: nextSetNumber,
    weight_kg: input.weightKg,
    reps: input.reps,
    duration_seconds: estimate.durationSeconds,
    rest_before_seconds: input.restBeforeSeconds ?? null,
    estimated_calories: estimate.calories,
    is_pr: detections.length > 0,
    notes: input.notes ?? null,
    created_at: now,
    updated_at: now,
    sync_state: 'pending',
    deleted_at: null,
  };

  const records: PersonalRecord[] = detections.map((detection) => ({
    id: newId(),
    user_id: input.userId,
    exercise_id: exercise.id,
    exercise_name_snapshot: exercise.name,
    kind: detection.kind,
    source_set_id: set.id,
    weight_kg: detection.weightKg,
    reps: detection.reps,
    value: detection.value,
    previous_value: detection.previousValue,
    achieved_at: now,
    workout_date: set.workout_date,
    created_at: now,
    updated_at: now,
    sync_state: 'pending',
    deleted_at: null,
  }));

  const loadKg = effectiveLoadKg(exercise, input.weightKg, bodyWeight);

  await transaction(async (txn) => {
    await saveRecord(
      'workout_sets',
      {
        ...set,
        effective_load_kg: loadKg,
        is_pr: set.is_pr ? 1 : 0,
      },
      { txn },
    );
    for (const record of records) {
      await saveRecord('personal_records', { ...record }, { txn });
    }
  });

  return { set, prs: detections, records, estimatedCalories: estimate.calories };
}

/**
 * Delete a mis-entered set, along with any PR it produced.
 *
 * Sets are immutable with respect to *sync* — the server never overwrites one —
 * but the user who typed a wrong number must be able to correct it, so an
 * explicit delete is supported and propagates as a tombstone.
 */
export async function deleteSet(setId: UUID): Promise<void> {
  const prs = await all<{ id: string }>(
    'SELECT id FROM personal_records WHERE source_set_id = ? AND deleted_at IS NULL',
    [setId],
  );
  await transaction(async (txn) => {
    await deleteRecord('workout_sets', setId, { txn });
    for (const pr of prs) {
      await deleteRecord('personal_records', pr.id, { txn });
    }
  });
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

/** Previous sessions for an exercise, newest first, grouped by date. */
export async function getExerciseHistory(
  userId: UUID,
  exerciseId: string,
  options: { limit?: number; excludeSessionId?: UUID } = {},
): Promise<ExerciseHistoryEntry[]> {
  const limit = options.limit ?? 5;
  const rows = await all<SetRow>(
    `SELECT * FROM workout_sets
      WHERE user_id = ? AND exercise_id = ? AND deleted_at IS NULL
        AND (? IS NULL OR session_id != ?)
      ORDER BY workout_date DESC, created_at ASC`,
    [userId, exerciseId, options.excludeSessionId ?? null, options.excludeSessionId ?? ''],
  );

  const bySession = new Map<string, ExerciseHistoryEntry>();
  for (const row of rows) {
    let entry = bySession.get(row.session_id);
    if (!entry) {
      if (bySession.size >= limit) continue;
      entry = {
        workoutDate: row.workout_date,
        sessionId: row.session_id,
        sets: [],
        topWeightKg: 0,
        volumeKg: 0,
      };
      bySession.set(row.session_id, entry);
    }
    entry.sets.push({
      setNumber: row.set_number,
      weightKg: row.weight_kg,
      reps: row.reps,
      isPR: toBool(row.is_pr),
    });
    entry.topWeightKg = Math.max(entry.topWeightKg, row.weight_kg);
    entry.volumeKg += row.effective_load_kg * row.reps;
  }

  return [...bySession.values()];
}

/**
 * Every exercise the user has logged at least one set of, most recently
 * performed first. Exercise pickers use it to lift what the user actually
 * trains above the rest of the catalogue.
 *
 * Ties on the same workout date fall back to when the set was written, so of
 * two exercises done on one day the later one ranks first.
 */
export async function getPerformedExerciseIds(userId: UUID): Promise<string[]> {
  const rows = await all<{ exercise_id: string }>(
    `SELECT exercise_id FROM workout_sets
      WHERE user_id = ? AND deleted_at IS NULL
      GROUP BY exercise_id
      ORDER BY MAX(workout_date) DESC, MAX(created_at) DESC`,
    [userId],
  );
  return rows.map((row) => row.exercise_id);
}

/** The single most recent session for an exercise, for the "previous" panel. */
export async function getLastPerformance(
  userId: UUID,
  exerciseId: string,
  excludeSessionId?: UUID,
): Promise<ExerciseHistoryEntry | null> {
  const history = await getExerciseHistory(userId, exerciseId, {
    limit: 1,
    excludeSessionId,
  });
  return history[0] ?? null;
}

/** All-time heaviest weight for an exercise, shown on the exercise card. */
export async function getMaxWeightFor(
  userId: UUID,
  exerciseId: string,
): Promise<number | null> {
  const row = await first<{ max_weight: number | null }>(
    `SELECT MAX(weight_kg) as max_weight FROM workout_sets
      WHERE user_id = ? AND exercise_id = ? AND deleted_at IS NULL`,
    [userId, exerciseId],
  );
  return row?.max_weight ?? null;
}

/** Best estimated 1RM for an exercise, or null when no low-rep set exists. */
export async function getBestEstimated1RM(
  userId: UUID,
  exerciseId: string,
): Promise<number | null> {
  const rows = await all<{ weight_kg: number; reps: number }>(
    `SELECT weight_kg, reps FROM workout_sets
      WHERE user_id = ? AND exercise_id = ? AND deleted_at IS NULL AND reps <= 12`,
    [userId, exerciseId],
  );
  let best: number | null = null;
  for (const row of rows) {
    const value = estimate1RM(row.weight_kg, row.reps);
    if (value != null && (best == null || value > best)) best = value;
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Personal records                                                    */
/* ------------------------------------------------------------------ */

export async function getPersonalRecords(
  userId: UUID,
  limit = 100,
): Promise<PersonalRecord[]> {
  const rows = await all<PRRow>(
    `SELECT * FROM personal_records
      WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY achieved_at DESC LIMIT ?`,
    [userId, limit],
  );
  return rows.map(mapPR);
}

export async function getMostRecentPR(userId: UUID): Promise<PersonalRecord | null> {
  const rows = await getPersonalRecords(userId, 1);
  return rows[0] ?? null;
}

export async function getPRsForSession(sessionId: UUID): Promise<PersonalRecord[]> {
  const rows = await all<PRRow>(
    `SELECT pr.* FROM personal_records pr
       JOIN workout_sets ws ON ws.id = pr.source_set_id
      WHERE ws.session_id = ? AND pr.deleted_at IS NULL
      ORDER BY pr.achieved_at ASC`,
    [sessionId],
  );
  return rows.map(mapPR);
}

export async function getPRsInRange(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<PersonalRecord[]> {
  const rows = await all<PRRow>(
    `SELECT * FROM personal_records
      WHERE user_id = ? AND deleted_at IS NULL
        AND workout_date BETWEEN ? AND ?
      ORDER BY achieved_at ASC`,
    [userId, start, end],
  );
  return rows.map(mapPR);
}

/* ------------------------------------------------------------------ */
/* Totals                                                              */
/* ------------------------------------------------------------------ */

export async function getSessionTotals(sessionId: UUID): Promise<SessionTotals> {
  const row = await first<{
    set_count: number;
    total_reps: number | null;
    volume: number | null;
    calories: number | null;
    rest: number | null;
    pr_count: number | null;
    exercise_count: number | null;
  }>(
    `SELECT
        COUNT(*) as set_count,
        SUM(reps) as total_reps,
        SUM(effective_load_kg * reps) as volume,
        SUM(estimated_calories) as calories,
        SUM(COALESCE(rest_before_seconds, 0)) as rest,
        SUM(is_pr) as pr_count,
        COUNT(DISTINCT workout_exercise_id) as exercise_count
       FROM workout_sets
      WHERE session_id = ? AND deleted_at IS NULL`,
    [sessionId],
  );

  const session = await getSession(sessionId);
  const durationSeconds =
    session && session.completed_at
      ? Math.max(
          0,
          Math.round(
            (new Date(session.completed_at).getTime() -
              new Date(session.started_at).getTime()) /
              1000,
          ),
        )
      : session
        ? Math.max(0, Math.round((Date.now() - new Date(session.started_at).getTime()) / 1000))
        : 0;

  return {
    exerciseCount: row?.exercise_count ?? 0,
    setCount: row?.set_count ?? 0,
    totalReps: row?.total_reps ?? 0,
    volumeKg: round1(row?.volume ?? 0),
    strengthCalories: round1(row?.calories ?? 0),
    totalRestSeconds: row?.rest ?? 0,
    durationSeconds,
    prCount: row?.pr_count ?? 0,
  };
}

/** Per-exercise breakdown for the completion summary. */
export async function getSessionExerciseBreakdown(
  sessionId: UUID,
): Promise<{ name: string; sets: number; topWeightKg: number; volumeKg: number }[]> {
  const rows = await all<{
    name: string;
    sets: number;
    top_weight: number | null;
    volume: number | null;
  }>(
    `SELECT we.exercise_name_snapshot as name,
            COUNT(ws.id) as sets,
            MAX(ws.weight_kg) as top_weight,
            SUM(ws.effective_load_kg * ws.reps) as volume
       FROM workout_exercises we
       LEFT JOIN workout_sets ws
         ON ws.workout_exercise_id = we.id AND ws.deleted_at IS NULL
      WHERE we.session_id = ? AND we.deleted_at IS NULL
      GROUP BY we.id
      HAVING sets > 0
      ORDER BY we.sort_order ASC`,
    [sessionId],
  );
  return rows.map((row) => ({
    name: row.name,
    sets: row.sets,
    topWeightKg: row.top_weight ?? 0,
    volumeKg: round1(row.volume ?? 0),
  }));
}

const round1 = (value: number): number => Math.round(value * 10) / 10;
