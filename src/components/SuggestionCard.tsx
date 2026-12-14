/**
 * One reviewable AI suggestion.
 *
 * Shared by the week review and the day check, because both are the same
 * transaction with the user: here is what should change, here is why, here is
 * the recorded data behind it, and nothing happens until you tap. Keeping one
 * component means the two surfaces cannot drift into making the same offer
 * look more or less authoritative than the other.
 *
 * The evidence block is visually distinct — a rule down its left edge — so the
 * numbers are findable at a glance. That is the part a user can check against
 * their own log, and the part that makes the rest trustworthy.
 */

import { StyleSheet, View } from 'react-native';
import type { PlanSuggestion } from '@/types';
import { palette, radius, spacing } from '@/constants/theme';
import { AppText } from './Text';
import { Button } from './Button';
import { Card, Row } from './Surface';
import { Badge } from './Feedback';
import { actionLabel, suggestionTarget } from '@/features/planner/applySuggestion';

/** Whether the user has acted on a suggestion yet. */
export type Decision = 'pending' | 'accepted' | 'rejected';

const SEVERITY_LABEL: Record<PlanSuggestion['severity'], string> = {
  important: 'Worth acting on',
  suggested: 'Suggested',
  info: 'For information',
};

export function SuggestionCard({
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
    suggestion.severity === 'important'
      ? 'warning'
      : suggestion.severity === 'info'
        ? 'info'
        : 'accent';

  return (
    <Card tone={decision === 'accepted' ? 'accent' : decision === 'rejected' ? 'raised' : 'default'}>
      <Row justify="space-between" align="center">
        <Badge label={SEVERITY_LABEL[suggestion.severity]} tone={severityTone} />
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
          <Button
            label="Reject"
            onPress={onReject}
            variant="secondary"
            size="sm"
            style={styles.flex}
          />
        </Row>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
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
