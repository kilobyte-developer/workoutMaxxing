/**
 * AI plan review.
 *
 * The analysis is advisory. Each suggestion is shown with what should change,
 * why, and which recorded data supports it, and nothing happens to the plan
 * until the user taps Accept on that specific card. "Keep original plan"
 * dismisses the whole set without touching anything.
 *
 * Offline, the last stored analysis is shown (clearly dated) and the screen
 * says that a fresh review is unavailable.
 */

import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { PlanAnalysis, PlanSuggestion } from '@/types';
import { palette, radius, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton } from '@/components/Button';
import { Card, Divider, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import { Badge, DetailRow, EmptyState, Loading, SectionHeader } from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { Chip } from '@/components/Inputs';
import { useAuth } from '@/providers/AuthProvider';
import { useSync } from '@/providers/SyncProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { getOrCreatePlan } from '@/database/repositories/planRepo';
import { getRecoverySnapshot } from '@/database/repositories/analyticsRepo';
import {
  getLatestRecommendation,
  parseAnalysis,
  saveRecommendation,
  setAcceptedStatus,
} from '@/database/repositories/aiRepo';
import { analyzeWorkoutPlan } from '@/services/ai';
import { actionLabel, applySuggestion, suggestionTarget } from '@/features/planner/applySuggestion';
import { muscleGroupColor, muscleGroupLabel } from '@/constants/muscles';
import { RECOVERY_LABEL_TEXT } from '@/utils/fatigue';
import {
  currentWeekStart,
  formatRange,
  isValidLocalDate,
  addDays,
  formatLongDate,
} from '@/utils/date';
import { formatHoursMinutes } from '@/utils/format';
import { tapMedium } from '@/utils/haptics';

type Decision = 'pending' | 'accepted' | 'rejected';

export default function PlanReview() {
  const params = useLocalSearchParams<{ week?: string }>();
  const router = useRouter();
  const { userId } = useAuth();
  const { online } = useSync();
  const { show } = useToast();

  const week =
    params.week && isValidLocalDate(params.week) ? params.week : currentWeekStart();

  const [analysis, setAnalysis] = useState<PlanAnalysis | null>(null);
  const [recordId, setRecordId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [stale, setStale] = useState(false);

  const context = useAsyncData(
    useCallback(async () => {
      if (!userId) return null;
      const [detail, recovery, stored] = await Promise.all([
        getOrCreatePlan(userId, week),
        getRecoverySnapshot(userId),
        getLatestRecommendation(userId, 'plan_analysis'),
      ]);

      // Show the stored analysis straight away; it is the only thing available
      // offline, and it saves re-running a review the user already paid for.
      const parsed = parseAnalysis<PlanAnalysis>(stored);
      if (parsed) {
        setAnalysis(parsed);
        setRecordId(stored?.id ?? null);
        setStale(stored?.subject_id !== detail.plan.id);
      }

      return { detail, recovery };
    }, [userId, week]),
  );

  const run = async () => {
    if (!context.data) return;
    setRunning(true);
    setFailure(null);
    try {
      const result = await analyzeWorkoutPlan(context.data.detail);
      if (!result.ok) {
        setFailure(result.message);
        return;
      }
      setAnalysis(result.data);
      setDecisions({});
      setStale(false);
      const record = await saveRecommendation({
        userId: userId!,
        type: 'plan_analysis',
        payload: result.data,
        subjectId: context.data.detail.plan.id,
      });
      setRecordId(record.id);
      tapMedium();
    } finally {
      setRunning(false);
    }
  };

  const accept = async (suggestion: PlanSuggestion) => {
    if (!context.data) return;
    // Re-read the plan so the suggestion is applied to its current state, not
    // to the snapshot the analysis was generated from.
    const fresh = await getOrCreatePlan(userId!, week);
    const outcome = await applySuggestion(suggestion, fresh);
    if (!outcome.ok) {
      show({ message: outcome.reason, tone: 'warning', icon: 'alert' });
      return;
    }
    setDecisions((previous) => ({ ...previous, [suggestion.id]: 'accepted' }));
    show({ message: outcome.description, tone: 'success', icon: 'check' });
    tapMedium();
    await context.reload();
    if (recordId) await setAcceptedStatus(recordId, 'accepted');
  };

  const reject = async (suggestion: PlanSuggestion) => {
    setDecisions((previous) => ({ ...previous, [suggestion.id]: 'rejected' }));
    if (recordId) {
      const anyAccepted = Object.values({ ...decisions, [suggestion.id]: 'rejected' }).includes(
        'accepted',
      );
      if (!anyAccepted) await setAcceptedStatus(recordId, 'rejected');
    }
  };

  const keepOriginal = async () => {
    if (recordId) await setAcceptedStatus(recordId, 'rejected');
    show({ message: 'Your plan is unchanged.', tone: 'neutral', icon: 'check' });
    router.back();
  };

  if (context.initialLoading || !userId) {
    return (
      <Screen>
        <Loading message="Gathering your training history" />
      </Screen>
    );
  }

  const detail = context.data?.detail;
  const recovery = context.data?.recovery;
  const pending = analysis?.suggestions.filter((s) => (decisions[s.id] ?? 'pending') === 'pending') ?? [];

  return (
    <Screen>
      <Row gap={spacing.md} align="center" style={styles.header}>
        <IconButton
          label="Back"
          onPress={() => router.back()}
          size={40}
          icon={<Icon name="chevronLeft" size={18} color={palette.text} />}
        />
        <View style={styles.flex}>
          <AppText variant="overline" tone="accent" uppercase>
            AI review
          </AppText>
          <AppText variant="h3">{formatRange(week, addDays(week, 6))}</AppText>
        </View>
      </Row>

      <ScreenScroll>
        {/* --- What the model is given ------------------------- */}
        <SectionHeader
          title="Context sent for review"
          subtitle="Recorded data only — no private profile details"
        />
        <Card tone="raised">
          <DetailRow
            label="Planned exercises this week"
            value={String(
              detail?.days.reduce((sum, entry) => sum + entry.exercises.length, 0) ?? 0,
            )}
          />
          <Divider />
          <DetailRow label="Sessions in the last 7 days" value={String(recovery?.sessionsLast7Days ?? 0)} />
          <Divider />
          <DetailRow label="Working sets in the last 7 days" value={String(recovery?.setsLast7Days ?? 0)} />
          <Divider />
          <DetailRow
            label="Average sleep"
            value={
              recovery?.averageSleepMinutesLast7Days != null
                ? formatHoursMinutes(recovery.averageSleepMinutesLast7Days)
                : 'Not recorded'
            }
          />
          <Divider />
          <DetailRow
            label="Recovery indicator"
            value={recovery ? RECOVERY_LABEL_TEXT[recovery.label] : '—'}
          />
        </Card>

        <AppText variant="caption" tone="faint" style={styles.gapTop}>
          Also included: previous weights, reps and sets per exercise, sets per
          muscle group, days since each group was last trained, measured rest
          between sets, recent records and your body-weight trend.
        </AppText>

        <Gap size={spacing.xl} />

        {/* --- Offline / failure ------------------------------- */}
        {!online && (
          <>
            <Card tone="raised">
              <Row gap={spacing.md} align="flex-start">
                <Icon name="cloud" size={20} color={palette.textMuted} />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">AI analysis is unavailable offline</AppText>
                  <AppText variant="small" tone="muted" style={styles.gapTop}>
                    Keep planning — everything you change is saved on this
                    device. Run the review when you are back online.
                  </AppText>
                </View>
              </Row>
            </Card>
            <Gap size={spacing.lg} />
          </>
        )}

        {failure && (
          <>
            <Card tone="danger">
              <Row gap={spacing.md} align="flex-start">
                <Icon name="alert" size={20} color={palette.danger} />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" tone="danger">
                    Review could not be completed
                  </AppText>
                  <AppText variant="small" tone="muted" style={styles.gapTop}>
                    {failure}
                  </AppText>
                </View>
              </Row>
            </Card>
            <Gap size={spacing.lg} />
          </>
        )}

        {/* --- Run button ------------------------------------- */}
        <Button
          label={analysis ? 'Run a fresh review' : 'Analyse my week with AI'}
          onPress={run}
          loading={running}
          disabled={!online}
          fullWidth
          icon={<Icon name="sparkles" size={16} color={palette.onAccent} />}
        />

        {running && (
          <AppText variant="caption" tone="faint" center style={styles.gapTop}>
            Reading your history and comparing it to this plan…
          </AppText>
        )}

        <Gap size={spacing.xl} />

        {/* --- Results --------------------------------------- */}
        {!analysis ? (
          <EmptyState
            title="No review yet"
            message="The review looks for excessive volume, muscle groups that may not have recovered, duplicated movement patterns, and places to progress. You decide what to apply."
            icon={<Icon name="sparkles" size={24} color={palette.textFaint} />}
          />
        ) : (
          <>
            {stale && (
              <>
                <Card tone="raised">
                  <Row gap={spacing.sm} align="center">
                    <Icon name="info" size={16} color={palette.warning} />
                    <AppText variant="caption" tone="muted" style={styles.flex}>
                      This review was generated for a different plan. Run a fresh
                      one for accurate suggestions.
                    </AppText>
                  </Row>
                </Card>
                <Gap size={spacing.md} />
              </>
            )}

            <Card tone="accent">
              <Row gap={spacing.md} align="flex-start">
                <Icon name="sparkles" size={20} color={palette.accent} />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">Summary</AppText>
                  <AppText variant="small" tone="muted" style={styles.gapTop}>
                    {analysis.summary}
                  </AppText>
                  <Row gap={spacing.xs} wrap style={styles.gapTop}>
                    <Badge label={analysis.model} />
                    <Badge label={`${formatLongDate(analysis.generatedAt.slice(0, 10))}`} />
                  </Row>
                </View>
              </Row>
            </Card>

            {(analysis.overloaded.length > 0 || analysis.undertrained.length > 0) && (
              <>
                <Gap size={spacing.lg} />
                <Row gap={spacing.md}>
                  {analysis.overloaded.length > 0 && (
                    <Card tone="raised" style={styles.flex}>
                      <AppText variant="overline" tone="warning" uppercase>
                        High volume
                      </AppText>
                      <Row gap={spacing.xs} wrap style={styles.gapTop}>
                        {analysis.overloaded.map((group) => (
                          <Chip
                            key={group}
                            label={muscleGroupLabel(group)}
                            size="sm"
                            selected
                            color={muscleGroupColor(group)}
                          />
                        ))}
                      </Row>
                    </Card>
                  )}
                  {analysis.undertrained.length > 0 && (
                    <Card tone="raised" style={styles.flex}>
                      <AppText variant="overline" tone="muted" uppercase>
                        Undertrained
                      </AppText>
                      <Row gap={spacing.xs} wrap style={styles.gapTop}>
                        {analysis.undertrained.map((group) => (
                          <Chip
                            key={group}
                            label={muscleGroupLabel(group)}
                            size="sm"
                            selected
                            color={muscleGroupColor(group)}
                          />
                        ))}
                      </Row>
                    </Card>
                  )}
                </Row>
              </>
            )}

            <Gap size={spacing.xl} />

            <SectionHeader
              title="Suggestions"
              subtitle={
                analysis.suggestions.length === 0
                  ? 'The model found nothing worth changing'
                  : `${pending.length} of ${analysis.suggestions.length} still to review`
              }
            />

            {analysis.suggestions.length === 0 ? (
              <EmptyState
                compact
                title="No changes suggested"
                message="Your plan looked reasonable against your recent history."
                icon={<Icon name="check" size={22} color={palette.success} />}
              />
            ) : (
              <View style={styles.list}>
                {analysis.suggestions.map((suggestion) => (
                  <SuggestionCard
                    key={suggestion.id}
                    suggestion={suggestion}
                    decision={decisions[suggestion.id] ?? 'pending'}
                    onAccept={() => void accept(suggestion)}
                    onReject={() => void reject(suggestion)}
                  />
                ))}
              </View>
            )}

            <Gap size={spacing.xl} />
            <Button label="Keep original plan" onPress={keepOriginal} variant="secondary" fullWidth />
            <AppText variant="caption" tone="faint" center style={styles.gapTop}>
              The final plan is yours. Nothing is applied unless you accept it.
            </AppText>
          </>
        )}
      </ScreenScroll>
    </Screen>
  );
}

function SuggestionCard({
  suggestion,
  decision,
  onAccept,
  onReject,
}: {
  suggestion: PlanSuggestion;
  decision: Decision;
  onAccept: () => void;
  onReject: () => void;
}) {
  const target = suggestionTarget(suggestion);
  const severityTone =
    suggestion.severity === 'important' ? 'warning' : suggestion.severity === 'info' ? 'info' : 'accent';

  return (
    <Card tone={decision === 'accepted' ? 'accent' : decision === 'rejected' ? 'raised' : 'default'}>
      <Row justify="space-between" align="center">
        <Badge
          label={suggestion.severity === 'important' ? 'Worth acting on' : suggestion.severity === 'info' ? 'For information' : 'Suggested'}
          tone={severityTone}
        />
        {decision !== 'pending' && (
          <Badge
            label={decision === 'accepted' ? 'Applied' : 'Rejected'}
            tone={decision === 'accepted' ? 'success' : 'neutral'}
          />
        )}
      </Row>

      {target && (
        <AppText variant="caption" tone="faint" style={styles.gapTop}>
          {target}
        </AppText>
      )}

      <AppText variant="bodyStrong" style={styles.gapTop}>
        {suggestion.what}
      </AppText>

      <View style={styles.reason}>
        <AppText variant="overline" tone="muted" uppercase>
          Why
        </AppText>
        <AppText variant="small" tone="muted">
          {suggestion.why}
        </AppText>
      </View>

      <View style={styles.evidence}>
        <AppText variant="overline" tone="accent" uppercase>
          Supporting data
        </AppText>
        <AppText variant="small" tone="muted">
          {suggestion.evidence}
        </AppText>
      </View>

      {decision === 'pending' && (
        <Row gap={spacing.sm} style={styles.actions}>
          <Button label={actionLabel(suggestion)} onPress={onAccept} size="sm" style={styles.flex} />
          <Button label="Reject" onPress={onReject} variant="secondary" size="sm" style={styles.flex} />
        </Row>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, paddingTop: spacing.sm },
  list: { gap: spacing.md },
  reason: { marginTop: spacing.md, gap: 2 },
  evidence: {
    marginTop: spacing.md,
    gap: 2,
    paddingLeft: spacing.md,
    borderLeftWidth: 2,
    borderLeftColor: palette.accent,
    borderRadius: radius.sm,
  },
  actions: { marginTop: spacing.lg },
});
