/**
 * AI recommendation repository.
 *
 * Stored analyses are what let a weekly report reference what the AI suggested
 * last time, and what lets the plan review survive going offline mid-review.
 * Accept/reject is recorded per analysis, never applied automatically.
 */

import type {
  AIRecommendationRow,
  AcceptedStatus,
  NarrativeAnalysis,
  PlanAnalysis,
  RecommendationType,
  UUID,
} from '@/types';
import { all, first } from '../sqlite/db';
import { saveRecord } from '../sync/records';
import { newId } from '@/utils/id';

interface Row {
  id: string;
  user_id: string;
  recommendation_type: string;
  recommendation_json: string;
  accepted_status: string;
  subject_id: string | null;
  created_at: string;
  updated_at: string;
  sync_state: string;
  deleted_at: string | null;
}

const map = (row: Row): AIRecommendationRow => ({
  id: row.id,
  user_id: row.user_id,
  recommendation_type: row.recommendation_type as RecommendationType,
  recommendation_json: row.recommendation_json,
  accepted_status: row.accepted_status as AcceptedStatus,
  subject_id: row.subject_id,
  created_at: row.created_at,
  updated_at: row.updated_at,
  sync_state: row.sync_state as AIRecommendationRow['sync_state'],
  deleted_at: row.deleted_at,
});

export async function saveRecommendation(input: {
  userId: UUID;
  type: RecommendationType;
  payload: PlanAnalysis | NarrativeAnalysis;
  subjectId?: UUID | null;
}): Promise<AIRecommendationRow> {
  const now = new Date().toISOString();
  const record: AIRecommendationRow = {
    id: newId(),
    user_id: input.userId,
    recommendation_type: input.type,
    recommendation_json: JSON.stringify(input.payload),
    accepted_status: 'pending',
    subject_id: input.subjectId ?? null,
    created_at: now,
    updated_at: now,
    sync_state: 'pending',
    deleted_at: null,
  };
  await saveRecord('ai_recommendations', { ...record });
  return record;
}

export async function getLatestRecommendation(
  userId: UUID,
  type: RecommendationType,
  subjectId?: UUID | null,
): Promise<AIRecommendationRow | null> {
  const row = subjectId
    ? await first<Row>(
        `SELECT * FROM ai_recommendations
          WHERE user_id = ? AND recommendation_type = ? AND subject_id = ? AND deleted_at IS NULL
          ORDER BY created_at DESC LIMIT 1`,
        [userId, type, subjectId],
      )
    : await first<Row>(
        `SELECT * FROM ai_recommendations
          WHERE user_id = ? AND recommendation_type = ? AND deleted_at IS NULL
          ORDER BY created_at DESC LIMIT 1`,
        [userId, type],
      );
  return row ? map(row) : null;
}

export async function getRecommendationHistory(
  userId: UUID,
  limit = 20,
): Promise<AIRecommendationRow[]> {
  const rows = await all<Row>(
    `SELECT * FROM ai_recommendations
      WHERE user_id = ? AND deleted_at IS NULL
      ORDER BY created_at DESC LIMIT ?`,
    [userId, limit],
  );
  return rows.map(map);
}

/**
 * Record the user's decision on an analysis.
 *
 * This only annotates the stored analysis — the plan itself is edited by the
 * planner screen in response to an explicit tap, never by this repository.
 */
export async function setAcceptedStatus(
  id: UUID,
  status: AcceptedStatus,
): Promise<void> {
  const row = await first<Row>('SELECT * FROM ai_recommendations WHERE id = ?', [id]);
  if (!row) return;
  await saveRecord('ai_recommendations', {
    ...map(row),
    accepted_status: status,
    updated_at: new Date().toISOString(),
  });
}

/** Parse a stored analysis, returning null when the payload is unreadable. */
export function parseAnalysis<T extends PlanAnalysis | NarrativeAnalysis>(
  record: AIRecommendationRow | null,
): T | null {
  if (!record) return null;
  try {
    return JSON.parse(record.recommendation_json) as T;
  } catch {
    return null;
  }
}

/** The most recent narrative analyses, so reports can cite earlier advice. */
export async function getRecentNarratives(
  userId: UUID,
  limit = 3,
): Promise<NarrativeAnalysis[]> {
  const rows = await all<Row>(
    `SELECT * FROM ai_recommendations
      WHERE user_id = ? AND deleted_at IS NULL
        AND recommendation_type IN ('weekly_report','range_report')
      ORDER BY created_at DESC LIMIT ?`,
    [userId, limit],
  );
  const results: NarrativeAnalysis[] = [];
  for (const row of rows) {
    const parsed = parseAnalysis<NarrativeAnalysis>(map(row));
    if (parsed) results.push(parsed);
  }
  return results;
}
