/**
 * Domain types shared by the SQLite layer, the sync engine, the Supabase
 * schema and the UI.
 *
 * Offline-first contract: every row's primary key is a UUID generated on the
 * device. That makes every push to Supabase an idempotent upsert keyed on a
 * value the device already owns, so a retried request can never create a
 * duplicate.
 */

/** A v4 UUID generated on-device via `expo-crypto`. */
export type UUID = string;
/** Absolute instant, ISO-8601 with timezone, e.g. `2026-12-10T18:05:00.000Z`. */
export type ISODateTime = string;
/** Calendar day in the *user's local* timezone, `YYYY-MM-DD`. Never UTC-shifted. */
export type LocalDate = string;

/* ------------------------------------------------------------------ */
/* Sync primitives                                                     */
/* ------------------------------------------------------------------ */

export type SyncState = 'pending' | 'synced' | 'failed';

/**
 * Columns every synchronised table carries locally.
 * `deleted_at` is a tombstone so deletions propagate instead of vanishing.
 */
export interface SyncMeta {
  updated_at: ISODateTime;
  sync_state: SyncState;
  deleted_at: ISODateTime | null;
}

export type SyncableEntity =
  | 'profiles'
  | 'weekly_checkins'
  | 'sleep_logs'
  | 'workout_plans'
  | 'plan_days'
  | 'planned_exercises'
  | 'workout_sessions'
  | 'workout_exercises'
  | 'workout_sets'
  | 'cardio_sessions'
  | 'cardio_segments'
  | 'personal_records'
  | 'custom_exercises'
  | 'ai_recommendations'
  | 'community_posts'
  | 'community_comments'
  | 'community_likes';

export type OutboxOp = 'upsert' | 'delete';

export interface OutboxRow {
  seq: number;
  entity: SyncableEntity;
  entity_id: UUID;
  op: OutboxOp;
  /** JSON snapshot of the row as it should exist remotely. */
  payload: string;
  attempts: number;
  /** Epoch ms; the sync engine skips rows until this moment passes. */
  next_attempt_at: number;
  last_error: string | null;
  created_at: ISODateTime;
}

export type ConnectionStatus = 'online' | 'offline';

export type SyncStatus =
  | { kind: 'synced'; lastSyncedAt: ISODateTime | null }
  | { kind: 'offline'; pending: number }
  | { kind: 'pending'; pending: number }
  | { kind: 'syncing'; pending: number }
  | { kind: 'failed'; pending: number; error: string };

/* ------------------------------------------------------------------ */
/* Exercise catalogue                                                  */
/* ------------------------------------------------------------------ */

export type MuscleGroup =
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'legs'
  | 'glutes'
  | 'core';

/**
 * Anatomical regions the illustration engine can highlight. These are finer
 * grained than `MuscleGroup` so that, for example, an incline press highlights
 * the upper pec specifically.
 */
export type MuscleRegion =
  | 'pec_upper'
  | 'pec_lower'
  | 'lat'
  | 'traps_upper'
  | 'traps_mid'
  | 'lower_back'
  | 'delt_front'
  | 'delt_side'
  | 'delt_rear'
  | 'biceps'
  | 'forearm'
  | 'triceps'
  | 'abs_upper'
  | 'abs_lower'
  | 'oblique'
  | 'quad'
  | 'hamstring'
  | 'glute'
  | 'calf'
  | 'adductor';

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'ez_bar'
  | 'cable'
  | 'machine'
  | 'smith_machine'
  | 'bodyweight'
  | 'assisted_machine'
  | 'other';

export type MovementCategory =
  | 'horizontal_push'
  | 'vertical_push'
  | 'horizontal_pull'
  | 'vertical_pull'
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'isolation'
  | 'core'
  | 'carry';

/** Which side of the body the anatomical illustration should show. */
export type AnatomyView = 'front' | 'back';

/**
 * How the load on an exercise is expressed, which determines how volume and
 * calories are computed.
 *
 * - `external`   weight entered is the load moved (barbell, machine)
 * - `bodyweight` weight entered is *added* load; bodyweight does the work
 * - `assisted`   weight entered *reduces* effective load (assisted pull-up)
 * - `isometric`  held for time; the "reps" field holds seconds (plank)
 */
export type LoadType = 'external' | 'bodyweight' | 'assisted' | 'isometric';

export interface Exercise {
  id: string;
  name: string;
  primaryMuscleGroup: MuscleGroup;
  /** All muscle groups this exercise contributes working sets to. */
  muscleGroups: MuscleGroup[];
  primaryRegions: MuscleRegion[];
  secondaryRegions: MuscleRegion[];
  equipment: Equipment;
  category: MovementCategory;
  anatomyView: AnatomyView;
  description: string;
  instructions: string[];
  /**
   * MET value used for the conservative calorie estimate. Sourced from the
   * Compendium of Physical Activities resistance-training entries
   * (3.5 light/moderate through 6.0 vigorous compound work).
   */
  met: number;
  loadType: LoadType;
  /** For `bodyweight`/`assisted`: share of bodyweight actually moved. */
  bodyweightFactor?: number;
  /** Optional override key into the illustration registry. */
  illustrationKey?: string;
  isCustom?: boolean;
}

export interface MuscleGroupMeta {
  id: MuscleGroup;
  label: string;
  /** Regions tinted when the whole group is selected (planner chips). */
  regions: MuscleRegion[];
  color: string;
}

/* ------------------------------------------------------------------ */
/* Profile                                                             */
/* ------------------------------------------------------------------ */

export type WeightUnit = 'kg' | 'lb';
export type CommunityVisibility = 'private' | 'public';

export interface Profile extends SyncMeta {
  id: UUID;
  display_name: string | null;
  email: string | null;
  avatar_url: string | null;
  timezone: string;
  weight_unit: WeightUnit;
  community_visibility: CommunityVisibility;
  /** Opt-in: offer to publish a post when a workout is finished (manual confirm). */
  share_workouts: boolean;
  /** Opt-in: offer to publish weekly summary posts. */
  share_weekly_summary: boolean;
  /** Separate, explicit opt-in before any body measurement can be shared. */
  share_body_metrics: boolean;
  /** Local weekday/time for the weekly planning reminder. 1 = Sunday. */
  reminder_weekday: number;
  reminder_hour: number;
  reminder_minute: number;
  created_at: ISODateTime;
}

/* ------------------------------------------------------------------ */
/* Check-ins, sleep                                                    */
/* ------------------------------------------------------------------ */

export interface WeeklyCheckin extends SyncMeta {
  id: UUID;
  user_id: UUID;
  /** Monday of the week the measurement belongs to (local date). */
  week_start_date: LocalDate;
  weight_kg: number;
  body_fat_percentage: number | null;
  created_at: ISODateTime;
}

export interface SleepLog extends SyncMeta {
  id: UUID;
  user_id: UUID;
  /** The local date the user *woke up* — the day the sleep is attributed to. */
  workout_date: LocalDate;
  sleep_started_at: ISODateTime;
  wake_up_at: ISODateTime;
  duration_minutes: number;
  created_at: ISODateTime;
}

/* ------------------------------------------------------------------ */
/* Planning                                                            */
/* ------------------------------------------------------------------ */

export type PlanStatus = 'draft' | 'active' | 'archived';

export interface WorkoutPlan extends SyncMeta {
  id: UUID;
  user_id: UUID;
  week_start_date: LocalDate;
  status: PlanStatus;
  created_at: ISODateTime;
}

export interface PlanDay extends SyncMeta {
  id: UUID;
  plan_id: UUID;
  user_id: UUID;
  workout_date: LocalDate;
  is_rest_day: boolean;
  /** One or two muscle groups chosen for the day. */
  muscle_groups: MuscleGroup[];
  created_at: ISODateTime;
}

export interface PlannedExercise extends SyncMeta {
  id: UUID;
  plan_day_id: UUID;
  user_id: UUID;
  exercise_id: string;
  /** Name captured at planning time so history survives catalogue edits. */
  exercise_name_snapshot: string;
  target_sets: number;
  target_reps_min: number;
  target_reps_max: number;
  target_rest_seconds: number;
  sort_order: number;
  created_at: ISODateTime;
}

/** A plan day joined with its exercises, as the planner UI consumes it. */
export interface PlanDayDetail {
  day: PlanDay;
  exercises: PlannedExercise[];
}

export interface WeekPlanDetail {
  plan: WorkoutPlan;
  days: PlanDayDetail[];
}

/* ------------------------------------------------------------------ */
/* Workout execution                                                   */
/* ------------------------------------------------------------------ */

export type CompletionStatus = 'in_progress' | 'completed' | 'abandoned';

export interface WorkoutSession extends SyncMeta {
  id: UUID;
  user_id: UUID;
  workout_date: LocalDate;
  started_at: ISODateTime;
  completed_at: ISODateTime | null;
  completion_status: CompletionStatus;
  /** Optional link back to the plan day this session was started from. */
  plan_day_id: UUID | null;
  notes: string | null;
  created_at: ISODateTime;
}

export interface WorkoutExercise extends SyncMeta {
  id: UUID;
  session_id: UUID;
  user_id: UUID;
  exercise_id: string;
  exercise_name_snapshot: string;
  sort_order: number;
  target_sets: number | null;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_rest_seconds: number | null;
  created_at: ISODateTime;
}

export interface WorkoutSet extends SyncMeta {
  id: UUID;
  user_id: UUID;
  workout_exercise_id: UUID;
  /** Denormalised for fast history/PR queries without a three-table join. */
  exercise_id: string;
  session_id: UUID;
  workout_date: LocalDate;
  set_number: number;
  weight_kg: number;
  reps: number;
  /** Measured or estimated time under load for this set. */
  duration_seconds: number;
  /** Actual rest taken before this set started, measured by the rest timer. */
  rest_before_seconds: number | null;
  estimated_calories: number;
  /** True when this set set a record at the moment it was logged. */
  is_pr: boolean;
  notes: string | null;
  created_at: ISODateTime;
}

export type PRKind = 'max_weight' | 'rep_record' | 'estimated_1rm';

export interface PersonalRecord extends SyncMeta {
  id: UUID;
  user_id: UUID;
  exercise_id: string;
  exercise_name_snapshot: string;
  kind: PRKind;
  /** The set that produced it, so PRs stay traceable and de-duplicable. */
  source_set_id: UUID;
  weight_kg: number;
  reps: number;
  /** Comparable magnitude: kg for max_weight, reps for rep_record, kg for e1RM. */
  value: number;
  previous_value: number | null;
  achieved_at: ISODateTime;
  workout_date: LocalDate;
  created_at: ISODateTime;
}

/** Result of evaluating a freshly logged set against local history. */
export interface PRDetection {
  kind: PRKind;
  value: number;
  previousValue: number | null;
  weightKg: number;
  reps: number;
  label: string;
}

/* ------------------------------------------------------------------ */
/* Cardio                                                             */
/* ------------------------------------------------------------------ */

export type CardioActivity = 'walking' | 'jogging' | 'running';
export type CardioEnvironment = 'treadmill' | 'outdoor';

export interface CardioSession extends SyncMeta {
  id: UUID;
  user_id: UUID;
  /** Cardio always belongs to a workout session so daily totals stay joined. */
  workout_session_id: UUID;
  workout_date: LocalDate;
  created_at: ISODateTime;
}

export interface CardioSegment extends SyncMeta {
  id: UUID;
  cardio_session_id: UUID;
  user_id: UUID;
  activity_type: CardioActivity;
  environment: CardioEnvironment;
  duration_seconds: number;
  distance_km: number | null;
  /**
   * Steps captured automatically for this segment, or null when it was
   * entered by hand or predates step capture. A recorded 0 is a real reading
   * and stays distinct from null.
   */
  steps: number | null;
  estimated_calories: number;
  sort_order: number;
  created_at: ISODateTime;
}

/** A draft segment held in UI state before it is committed to the database. */
export interface CardioSegmentDraft {
  id: UUID;
  activity_type: CardioActivity;
  environment: CardioEnvironment;
  duration_seconds: number;
  distance_km: number | null;
  /** Populated by automatic capture; null when the user typed the numbers. */
  steps: number | null;
}

export interface CardioActivityTotals {
  durationSeconds: number;
  distanceKm: number;
  calories: number;
}

export interface CardioTotals {
  durationSeconds: number;
  distanceKm: number;
  calories: number;
  byActivity: Record<CardioActivity, CardioActivityTotals>;
}

/* ------------------------------------------------------------------ */
/* AI                                                                  */
/* ------------------------------------------------------------------ */

export type RecommendationType = 'plan_analysis' | 'weekly_report' | 'range_report';
export type AcceptedStatus = 'pending' | 'accepted' | 'rejected';

export interface AIRecommendationRow extends SyncMeta {
  id: UUID;
  user_id: UUID;
  recommendation_type: RecommendationType;
  /** Serialised `PlanAnalysis` or `NarrativeAnalysis`. */
  recommendation_json: string;
  accepted_status: AcceptedStatus;
  /** Plan the analysis refers to, when applicable. */
  subject_id: UUID | null;
  created_at: ISODateTime;
}

export type PlanSuggestionAction =
  | 'remove_exercise'
  | 'replace_exercise'
  | 'reduce_volume'
  | 'increase_volume'
  | 'add_exercise'
  | 'add_rest';

/** One reviewable AI suggestion. Never applied without explicit user action. */
export interface PlanSuggestion {
  id: string;
  action: PlanSuggestionAction;
  /** Local date of the plan day the suggestion targets. */
  targetDate: LocalDate | null;
  /** Catalogue id of the exercise to remove/replace, when applicable. */
  targetExerciseId: string | null;
  /** Catalogue id of the replacement/addition, when applicable. */
  replacementExerciseId: string | null;
  /** Human-readable summary: *what* should change. */
  what: string;
  /** *Why* it should change. */
  why: string;
  /** Which recorded data supports it. */
  evidence: string;
  /** Suggested set count when the action changes volume. */
  suggestedSets: number | null;
  severity: 'info' | 'suggested' | 'important';
}

export interface PlanAnalysis {
  summary: string;
  suggestions: PlanSuggestion[];
  /** Muscle groups the model judged undertrained in the plan. */
  undertrained: MuscleGroup[];
  /** Muscle groups the model judged at risk of excessive volume. */
  overloaded: MuscleGroup[];
  generatedAt: ISODateTime;
  model: string;
}

/**
 * The verdict of a single-day check.
 *
 * One value, chosen by the model, because the question the user asked has one
 * answer: train this day as planned, cut it back, add to it, or move it.
 */
export type DayReviewVerdict = 'ready' | 'reduce' | 'add' | 'reschedule';

/** How recovered one muscle group is, as the review read it. */
export type ReadinessState =
  | 'recovered'
  | 'partially_recovered'
  | 'not_recovered'
  /** Nothing recorded for this group — never guessed at. */
  | 'unknown';

/** Systemic load across the week, as distinct from one muscle group. */
export type SystemicLoadState = 'low' | 'moderate' | 'high' | 'unknown';

export interface MuscleReadiness {
  muscleGroup: MuscleGroup;
  state: ReadinessState;
  /** The recorded numbers behind the state, for the user to check. */
  detail: string;
}

/**
 * A single planned day, reviewed before the user commits to it.
 *
 * Shares `PlanSuggestion` with the week review on purpose: both are applied
 * through `applySuggestion`, so there is one audited path from AI output to a
 * changed plan rather than two.
 *
 * Not persisted in `ai_recommendations`. This is a gate the user passes through
 * in the moment — what survives it is the plan itself, which is already stored
 * and synced. The week review is the analysis that gets kept.
 */
export interface DayReview {
  focusDate: LocalDate;
  verdict: DayReviewVerdict;
  /** One short line, shown first. */
  headline: string;
  summary: string;
  readiness: MuscleReadiness[];
  wholeBody: { state: SystemicLoadState; detail: string };
  suggestions: PlanSuggestion[];
  generatedAt: ISODateTime;
  model: string;
}

export interface NarrativeObservation {
  title: string;
  detail: string;
  evidence: string;
}

export interface NarrativeAnalysis {
  summary: string;
  observations: NarrativeObservation[];
  nextPeriodSuggestions: string[];
  generatedAt: ISODateTime;
  model: string;
}

/* ------------------------------------------------------------------ */
/* Recovery / fatigue (deterministic)                                  */
/* ------------------------------------------------------------------ */

export type RecoveryLabel = 'well_recovered' | 'moderate_fatigue' | 'recovery_may_be_insufficient';

export interface MuscleGroupLoad {
  muscleGroup: MuscleGroup;
  /** Days since the group was last trained; null when never recorded. */
  daysSinceLastTrained: number | null;
  setsLast7Days: number;
  volumeKgLast7Days: number;
}

/**
 * Deterministically computed recovery signal. Explicitly an estimate derived
 * from logged training and sleep, not a physiological measurement.
 */
export interface RecoverySnapshot {
  label: RecoveryLabel;
  /** 0-100. Higher = better recovered. */
  score: number;
  /** Plain-language reasons, each traceable to a recorded number. */
  reasons: string[];
  sessionsLast7Days: number;
  setsLast7Days: number;
  averageSleepMinutesLast7Days: number | null;
  sleepNightsRecorded: number;
  byMuscleGroup: MuscleGroupLoad[];
}

/* ------------------------------------------------------------------ */
/* Dashboard / reporting view models                                   */
/* ------------------------------------------------------------------ */

export interface SessionTotals {
  exerciseCount: number;
  setCount: number;
  totalReps: number;
  volumeKg: number;
  strengthCalories: number;
  totalRestSeconds: number;
  durationSeconds: number;
  prCount: number;
}

export interface WorkoutSummary {
  session: WorkoutSession;
  totals: SessionTotals;
  prs: PersonalRecord[];
  cardio: CardioTotals | null;
  sleepMinutes: number | null;
  exercises: { name: string; sets: number; topWeightKg: number; volumeKg: number }[];
}

export interface WeightPoint {
  date: LocalDate;
  weightKg: number;
  bodyFatPercentage: number | null;
}

export interface DashboardData {
  profile: Profile | null;
  latestCheckin: WeeklyCheckin | null;
  previousCheckin: WeeklyCheckin | null;
  weekPlan: WeekPlanDetail | null;
  todayPlan: PlanDayDetail | null;
  todaySession: WorkoutSession | null;
  todayProgress: { completedSets: number; plannedSets: number };
  weeklyVolumeKg: number;
  weeklyCardioMinutes: number;
  weeklySessionsCompleted: number;
  weeklySessionsPlanned: number;
  recentPR: PersonalRecord | null;
  weightTrend: WeightPoint[];
  todaySleepMinutes: number | null;
  recovery: RecoverySnapshot;
}

export interface ExerciseHistorySet {
  setNumber: number;
  weightKg: number;
  reps: number;
  isPR: boolean;
}

export interface ExerciseHistoryEntry {
  workoutDate: LocalDate;
  sessionId: UUID;
  sets: ExerciseHistorySet[];
  topWeightKg: number;
  volumeKg: number;
}

export interface ReportRange {
  start: LocalDate;
  end: LocalDate;
}

export interface ExerciseReportRow {
  exerciseId: string;
  exerciseName: string;
  primaryMuscleGroup: MuscleGroup | null;
  sessions: number;
  sets: number;
  reps: number;
  volumeKg: number;
  topWeightKg: number;
  bestEstimated1RM: number | null;
}

export interface MuscleGroupReportRow {
  muscleGroup: MuscleGroup;
  sets: number;
  volumeKg: number;
  sessions: number;
}

export interface StrengthProgressionSeries {
  exerciseId: string;
  exerciseName: string;
  points: { date: LocalDate; topWeightKg: number; estimated1RM: number }[];
}

export interface ReportData {
  range: ReportRange;
  generatedAt: ISODateTime;
  profile: Profile | null;
  startWeightKg: number | null;
  endWeightKg: number | null;
  startBodyFat: number | null;
  endBodyFat: number | null;
  checkins: WeeklyCheckin[];
  sessionsCompleted: number;
  sessionsPlanned: number;
  sessionsInProgress: number;
  totals: SessionTotals;
  exercises: ExerciseReportRow[];
  muscleGroups: MuscleGroupReportRow[];
  prs: PersonalRecord[];
  cardio: CardioTotals;
  cardioSegments: (CardioSegment & { workout_date: LocalDate })[];
  sleep: SleepLog[];
  averageSleepMinutes: number | null;
  dailyVolume: { date: LocalDate; volumeKg: number; sets: number }[];
  strengthProgression: StrengthProgressionSeries[];
  recovery: RecoverySnapshot;
  ai: NarrativeAnalysis | null;
  /** Set when AI analysis could not be produced (offline / API failure). */
  aiUnavailableReason: string | null;
}

/* ------------------------------------------------------------------ */
/* Community                                                           */
/* ------------------------------------------------------------------ */

export type CommunityPostType = 'progress' | 'workout' | 'pr' | 'weekly_summary';

export interface CommunityPost extends SyncMeta {
  id: UUID;
  user_id: UUID;
  post_type: CommunityPostType;
  content: string;
  /** Non-sensitive, user-approved stats rendered on the card. */
  metrics_json: string | null;
  created_at: ISODateTime;
}

/** Public projection returned by the `community_feed` view. Never has email. */
export interface CommunityFeedItem {
  id: UUID;
  user_id: UUID;
  display_name: string | null;
  avatar_url: string | null;
  post_type: CommunityPostType;
  content: string;
  metrics_json: string | null;
  created_at: ISODateTime;
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
}

export interface CommunityComment extends SyncMeta {
  id: UUID;
  post_id: UUID;
  user_id: UUID;
  content: string;
  created_at: ISODateTime;
}

export interface CommunityCommentView extends CommunityComment {
  display_name: string | null;
  avatar_url: string | null;
}

export interface CommunityLike extends SyncMeta {
  id: UUID;
  post_id: UUID;
  user_id: UUID;
  created_at: ISODateTime;
}

export interface PublicProfileSummary {
  user_id: UUID;
  display_name: string | null;
  avatar_url: string | null;
  created_at: ISODateTime;
  post_count: number;
}

/** Shape stored in `community_posts.metrics_json`. All fields optional. */
export interface CommunityPostMetrics {
  exercises?: number;
  sets?: number;
  volumeKg?: number;
  durationMinutes?: number;
  prs?: number;
  cardioMinutes?: number;
  cardioDistanceKm?: number;
  /** Only present when `share_body_metrics` is explicitly enabled. */
  weightKg?: number;
  bodyFatPercentage?: number;
}
