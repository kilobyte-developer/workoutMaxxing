/**
 * The day check.
 *
 * Opened by the "Check this day" button on the day planner, while the request
 * is still in flight, so the user sees that something is happening rather than
 * a frozen button.
 *
 * The sheet leads with the verdict because that is the question that was asked
 * — is this day the right amount of work — and a list of suggestions is not an
 * answer to it. Underneath: how recovered each targeted muscle group is, the
 * whole-body read, then whatever specific changes the review proposed.
 *
 * Nothing here changes the plan on its own. Each suggestion is applied only by
 * tapping its own button, through the same `applySuggestion` path the week
 * review uses, and the footer always offers to keep the day exactly as it is.
 * A review that said "reduce" is advice, not a lock.
 */

import { StyleSheet, View } from 'react-native';
import type { DayReview, DayReviewVerdict, PlanSuggestion, ReadinessState } from '@/types';
import type { IconName } from './Icon';
import { palette, spacing } from '@/constants/theme';
import { AppText } from './Text';
import { Button } from './Button';
import { Card, Divider, Gap, Row } from './Surface';
import { Badge, EmptyState, Loading, SectionHeader } from './Feedback';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { SuggestionCard, type Decision } from './SuggestionCard';
import { muscleGroupColor, muscleGroupLabel } from '@/constants/muscles';
import { formatLongDate } from '@/utils/date';

/**
 * How each verdict is presented.
 *
 * `ready` is deliberately as prominent as the others. "This is fine" is the
 * most common correct answer and the one the user most wants to see, so it
 * gets a real card rather than an absence of one.
 */
const VERDICT: Record<
  DayReviewVerdict,
  { label: string; icon: IconName; color: string; tone: 'accent' | 'raised' | 'danger' }
> = {
  ready: { label: 'Good to train', icon: 'check', color: palette.success, tone: 'accent' },
  reduce: { label: 'More than your recovery supports', icon: 'alert', color: palette.warning, tone: 'danger' },
  add: { label: 'Room for more', icon: 'trending', color: palette.accent, tone: 'accent' },
  reschedule: { label: 'Better on another day', icon: 'calendar', color: palette.warning, tone: 'danger' },
};

const READINESS: Record<ReadinessState, { label: string; color: string }> = {
  recovered: { label: 'Recovered', color: palette.success },
  partially_recovered: { label: 'Part recovered', color: palette.warning },
  not_recovered: { label: 'Not recovered', color: palette.danger },
  unknown: { label: 'Not recorded', color: palette.textFaint },
};

const LOAD_LABEL: Record<DayReview['wholeBody']['state'], string> = {
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  unknown: 'Not recorded',
};

export interface DayReviewSheetProps {
  visible: boolean;
  date: string;
  review: DayReview | null;
  running: boolean;
  /** User-facing failure text, or null. */
  failure: string | null;
  decisions: Record<string, Decision>;
  /** True once a suggestion has been applied, so the review is out of date. */
  changed: boolean;
  onClose: () => void;
  onRun: () => void;
  onAccept: (suggestion: PlanSuggestion) => void;
  onReject: (suggestion: PlanSuggestion) => void;
}

export function DayReviewSheet({
  visible,
  date,
  review,
  running,
  failure,
  decisions,
  changed,
  onClose,
  onRun,
  onAccept,
  onReject,
}: DayReviewSheetProps) {
  const pending =
    review?.suggestions.filter((entry) => (decisions[entry.id] ?? 'pending') === 'pending') ?? [];

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Day check"
      subtitle={formatLongDate(date)}
      tall
      footer={
        <Row gap={spacing.sm}>
          {changed && !running && (
            <Button label="Check again" onPress={onRun} variant="secondary" style={styles.flex} />
          )}
          <Button
            label={review?.verdict === 'ready' ? 'Keep this day' : 'Done'}
            onPress={onClose}
            style={styles.flex}
          />
        </Row>
      }
    >
      {running ? (
        <Loading message="Reading your recovery and this week's load" />
      ) : failure ? (
        <>
          <Card tone="danger">
            <Row gap={spacing.md} align="flex-start">
              <Icon name="alert" size={20} color={palette.danger} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong" tone="danger">
                  The check could not run
                </AppText>
                <AppText variant="small" tone="muted" style={styles.gapTop}>
                  {failure}
                </AppText>
              </View>
            </Row>
          </Card>
          <Gap size={spacing.md} />
          <Button label="Try again" onPress={onRun} variant="secondary" fullWidth />
          <AppText variant="caption" tone="faint" center style={styles.gapTop}>
            Your day is saved either way. The check is optional.
          </AppText>
        </>
      ) : !review ? (
        <EmptyState
          compact
          title="No check yet"
          message="Run the check to see how this day sits against your recent volume and recovery."
          icon={<Icon name="sparkles" size={22} color={palette.textFaint} />}
        />
      ) : (
        <>
          {/* --- Verdict ---------------------------------------- */}
          <Card tone={VERDICT[review.verdict].tone}>
            <Row gap={spacing.md} align="flex-start">
              <Icon
                name={VERDICT[review.verdict].icon}
                size={20}
                color={VERDICT[review.verdict].color}
              />
              <View style={styles.flex}>
                <AppText variant="overline" uppercase style={{ color: VERDICT[review.verdict].color }}>
                  {VERDICT[review.verdict].label}
                </AppText>
                <AppText variant="bodyStrong" style={styles.gapTop}>
                  {review.headline}
                </AppText>
                <AppText variant="small" tone="muted" style={styles.gapTop}>
                  {review.summary}
                </AppText>
              </View>
            </Row>
          </Card>

          {changed && (
            <>
              <Gap size={spacing.md} />
              <Card tone="raised">
                <Row gap={spacing.sm} align="center">
                  <Icon name="info" size={16} color={palette.warning} />
                  <AppText variant="caption" tone="muted" style={styles.flex}>
                    You have changed this day since the check ran. Run it again for an
                    up-to-date verdict.
                  </AppText>
                </Row>
              </Card>
            </>
          )}

          {/* --- Readiness -------------------------------------- */}
          {review.readiness.length > 0 && (
            <>
              <Gap size={spacing.xl} />
              <SectionHeader
                title="Recovery by muscle group"
                subtitle="From recorded sets and how long since each was trained"
              />
              <Card tone="raised">
                {review.readiness.map((entry, index) => (
                  <View key={entry.muscleGroup}>
                    {index > 0 && <Divider />}
                    <View style={index > 0 ? styles.readinessRow : undefined}>
                      <Row justify="space-between" align="center" gap={spacing.sm}>
                        <Row gap={spacing.sm} align="center" style={styles.flex}>
                          <View
                            style={[
                              styles.dot,
                              { backgroundColor: muscleGroupColor(entry.muscleGroup) },
                            ]}
                          />
                          <AppText variant="bodyStrong">
                            {muscleGroupLabel(entry.muscleGroup)}
                          </AppText>
                        </Row>
                        <AppText
                          variant="caption"
                          uppercase
                          style={{ color: READINESS[entry.state].color }}
                        >
                          {READINESS[entry.state].label}
                        </AppText>
                      </Row>
                      <AppText variant="small" tone="muted" style={styles.gapTop}>
                        {entry.detail}
                      </AppText>
                    </View>
                  </View>
                ))}
              </Card>
            </>
          )}

          {/* --- Whole body ------------------------------------- */}
          <Gap size={spacing.lg} />
          <Card tone="raised">
            <Row justify="space-between" align="center">
              <AppText variant="overline" tone="muted" uppercase>
                Whole-body load
              </AppText>
              <Badge
                label={LOAD_LABEL[review.wholeBody.state]}
                tone={
                  review.wholeBody.state === 'high'
                    ? 'warning'
                    : review.wholeBody.state === 'low'
                      ? 'info'
                      : 'neutral'
                }
              />
            </Row>
            <AppText variant="small" tone="muted" style={styles.gapTop}>
              {review.wholeBody.detail}
            </AppText>
          </Card>

          {/* --- Suggestions ------------------------------------ */}
          <Gap size={spacing.xl} />
          <SectionHeader
            title="Suggestions"
            subtitle={
              review.suggestions.length === 0
                ? 'Nothing to change'
                : `${pending.length} of ${review.suggestions.length} still to review`
            }
          />

          {review.suggestions.length === 0 ? (
            <EmptyState
              compact
              title="No changes suggested"
              message="This day looked reasonable against your recent history."
              icon={<Icon name="check" size={22} color={palette.success} />}
            />
          ) : (
            <View style={styles.list}>
              {review.suggestions.map((suggestion) => (
                <SuggestionCard
                  key={suggestion.id}
                  suggestion={suggestion}
                  decision={decisions[suggestion.id] ?? 'pending'}
                  onAccept={() => onAccept(suggestion)}
                  onReject={() => onReject(suggestion)}
                />
              ))}
            </View>
          )}

          <Gap size={spacing.lg} />
          <Row gap={spacing.xs} wrap>
            <Badge label={review.model} />
            <Badge label="Advice, not a rule" tone="info" />
          </Row>
          <AppText variant="caption" tone="faint" style={styles.gapTop}>
            This reads your training log. It is not a medical assessment, and nothing is
            applied to your plan unless you tap it.
          </AppText>
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
  list: { gap: spacing.md },
  readinessRow: { paddingTop: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
