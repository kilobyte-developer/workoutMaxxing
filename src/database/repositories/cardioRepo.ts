/**
 * Cardio repository.
 *
 * A cardio session is a container; the real data is its ordered segments. Each
 * segment stores its own duration, distance and calorie estimate, and session
 * totals are always the sum of the segments — never a re-estimate of the whole
 * session as one generic activity.
 */

import type {
  CardioActivity,
  CardioEnvironment,
  CardioSegment,
  CardioSegmentDraft,
  CardioSession,
  CardioTotals,
  LocalDate,
  UUID,
  WorkoutSession,
} from '@/types';
import { all, first, transaction } from '../sqlite/db';
import { deleteRecord, saveRecord } from '../sync/records';
import { newId } from '@/utils/id';
import { estimateCardioSegment, sumCardioSegments } from '@/utils/calories';

interface CardioSessionRow {
  id: string;
  user_id: string;
  workout_session_id: string;
  workout_date: string;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

interface SegmentRow {
  id: string;
  cardio_session_id: string;
  user_id: string;
  activity_type: string;
  environment: string;
  duration_seconds: number;
  distance_km: number | null;
  steps: number | null;
  estimated_calories: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

const mapSession = (row: CardioSessionRow): CardioSession => ({
  id: row.id,
  user_id: row.user_id,
  workout_session_id: row.workout_session_id,
  workout_date: row.workout_date,
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as CardioSession['sync_state'],
  deleted_at: row.deleted_at,
});

const mapSegment = (row: SegmentRow): CardioSegment => ({
  id: row.id,
  cardio_session_id: row.cardio_session_id,
  user_id: row.user_id,
  activity_type: row.activity_type as CardioActivity,
  environment: row.environment as CardioEnvironment,
  duration_seconds: row.duration_seconds,
  steps: row.steps ?? null,
  distance_km: row.distance_km,
  estimated_calories: row.estimated_calories,
  sort_order: row.sort_order,
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as CardioSegment['sync_state'],
  deleted_at: row.deleted_at,
});

export async function getCardioSessionForWorkout(
  workoutSessionId: UUID,
): Promise<CardioSession | null> {
  const row = await first<CardioSessionRow>(
    `SELECT * FROM cardio_sessions
      WHERE workout_session_id = ? AND deleted_at IS NULL`,
    [workoutSessionId],
  );
  return row ? mapSession(row) : null;
}

export async function getSegments(cardioSessionId: UUID): Promise<CardioSegment[]> {
  const rows = await all<SegmentRow>(
    `SELECT * FROM cardio_segments
      WHERE cardio_session_id = ? AND deleted_at IS NULL
      ORDER BY sort_order ASC, created_at ASC`,
    [cardioSessionId],
  );
  return rows.map(mapSegment);
}

export async function getSegmentsForWorkout(
  workoutSessionId: UUID,
): Promise<CardioSegment[]> {
  const session = await getCardioSessionForWorkout(workoutSessionId);
  if (!session) return [];
  return getSegments(session.id);
}

/**
 * Replace a workout's cardio with the given segment list.
 *
 * The whole set of segments is rewritten in one transaction: segments the user
 * removed are tombstoned, the rest are upserted with fresh sort orders and
 * per-segment calorie estimates. Passing an empty list removes the cardio
 * session entirely, which is how "no cardio today" is represented.
 */
export async function saveCardioSegments(
  workoutSession: WorkoutSession,
  drafts: CardioSegmentDraft[],
  bodyWeightKg: number | null,
): Promise<{ session: CardioSession | null; segments: CardioSegment[]; totals: CardioTotals }> {
  const now = new Date().toISOString();
  const existingSession = await getCardioSessionForWorkout(workoutSession.id);
  const existingSegments = existingSession ? await getSegments(existingSession.id) : [];

  const usable = drafts.filter((draft) => draft.duration_seconds > 0);

  if (usable.length === 0) {
    if (existingSession) {
      await transaction(async (txn) => {
        for (const segment of existingSegments) {
          await deleteRecord('cardio_segments', segment.id, { txn });
        }
        await deleteRecord('cardio_sessions', existingSession.id, { txn });
      });
    }
    return { session: null, segments: [], totals: emptyTotals() };
  }

  const session: CardioSession =
    existingSession ?? {
      id: newId(),
      user_id: workoutSession.user_id,
      workout_session_id: workoutSession.id,
      workout_date: workoutSession.workout_date,
      created_at: now,
      updated_at: now,
      sync_state: 'pending',
      deleted_at: null,
    };

  const keptIds = new Set(usable.map((draft) => draft.id));
  const removed = existingSegments.filter((segment) => !keptIds.has(segment.id));

  const segments: CardioSegment[] = usable.map((draft, index) => {
    const estimate = estimateCardioSegment(draft, bodyWeightKg ?? 0);
    const previous = existingSegments.find((segment) => segment.id === draft.id);
    return {
      id: draft.id,
      cardio_session_id: session.id,
      user_id: workoutSession.user_id,
      activity_type: draft.activity_type,
      environment: draft.environment,
      duration_seconds: draft.duration_seconds,
      distance_km: draft.distance_km,
      steps: draft.steps,
      estimated_calories: estimate.calories,
      sort_order: index,
      created_at: previous?.created_at ?? now,
      updated_at: now,
      sync_state: 'pending',
      deleted_at: null,
    };
  });

  await transaction(async (txn) => {
    await saveRecord(
      'cardio_sessions',
      { ...session, updated_at: now },
      { txn },
    );
    for (const segment of segments) {
      await saveRecord('cardio_segments', { ...segment }, { txn });
    }
    for (const segment of removed) {
      await deleteRecord('cardio_segments', segment.id, { txn });
    }
  });

  return {
    session,
    segments,
    totals: sumCardioSegments(segments, bodyWeightKg ?? 0),
  };
}

export async function getCardioTotalsForWorkout(
  workoutSessionId: UUID,
  bodyWeightKg: number | null,
): Promise<CardioTotals | null> {
  const segments = await getSegmentsForWorkout(workoutSessionId);
  if (segments.length === 0) return null;
  return sumCardioSegments(segments, bodyWeightKg ?? 0);
}

/** Segments across a date range, each tagged with the day it belongs to. */
export async function getCardioSegmentsInRange(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<(CardioSegment & { workout_date: LocalDate })[]> {
  const rows = await all<SegmentRow & { workout_date: string }>(
    `SELECT cs.*, c.workout_date as workout_date
       FROM cardio_segments cs
       JOIN cardio_sessions c ON c.id = cs.cardio_session_id
      WHERE cs.user_id = ? AND cs.deleted_at IS NULL AND c.deleted_at IS NULL
        AND c.workout_date BETWEEN ? AND ?
      ORDER BY c.workout_date ASC, cs.sort_order ASC`,
    [userId, start, end],
  );
  return rows.map((row) => ({ ...mapSegment(row), workout_date: row.workout_date }));
}

export async function getCardioTotalsInRange(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
  bodyWeightKg: number | null,
): Promise<CardioTotals> {
  const segments = await getCardioSegmentsInRange(userId, start, end);
  return sumCardioSegments(segments, bodyWeightKg ?? 0);
}

/** Total cardio minutes in a range, for the dashboard tile. */
export async function getCardioMinutesInRange(
  userId: UUID,
  start: LocalDate,
  end: LocalDate,
): Promise<number> {
  const row = await first<{ total: number | null }>(
    `SELECT SUM(cs.duration_seconds) as total
       FROM cardio_segments cs
       JOIN cardio_sessions c ON c.id = cs.cardio_session_id
      WHERE cs.user_id = ? AND cs.deleted_at IS NULL AND c.deleted_at IS NULL
        AND c.workout_date BETWEEN ? AND ?`,
    [userId, start, end],
  );
  return Math.round((row?.total ?? 0) / 60);
}

export function emptyTotals(): CardioTotals {
  return {
    durationSeconds: 0,
    distanceKm: 0,
    calories: 0,
    byActivity: {
      walking: { durationSeconds: 0, distanceKm: 0, calories: 0 },
      jogging: { durationSeconds: 0, distanceKm: 0, calories: 0 },
      running: { durationSeconds: 0, distanceKm: 0, calories: 0 },
    },
  };
}

/** Convert stored segments into editable drafts for the cardio sheet. */
export function toDrafts(segments: CardioSegment[]): CardioSegmentDraft[] {
  return segments.map((segment) => ({
    id: segment.id,
    activity_type: segment.activity_type,
    environment: segment.environment,
    duration_seconds: segment.duration_seconds,
    distance_km: segment.distance_km,
    steps: segment.steps,
  }));
}

export function newDraft(
  activity: CardioActivity = 'walking',
  environment: CardioEnvironment = 'treadmill',
): CardioSegmentDraft {
  return {
    id: newId(),
    activity_type: activity,
    environment,
    duration_seconds: 10 * 60,
    distance_km: null,
    steps: null,
  };
}
