/**
 * Reports.
 *
 * Generates a report for a complete week or any custom date range, from logged
 * records only. AI narrative is requested when there is a connection and is
 * strictly additive — if it fails, the report is still produced and says that
 * AI insights were unavailable.
 *
 * Two exports: an LLM-friendly Markdown context document, and a designed PDF.
 */

import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { LocalDate, NarrativeAnalysis, ReportData } from '@/types';
import { control, palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton } from '@/components/Button';
import { Card, Divider, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import {
  Badge,
  DetailRow,
  EmptyState,
  Loading,
  SectionHeader,
  StatTile,
} from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { SegmentedControl } from '@/components/Inputs';
import { DateTimeField } from '@/components/DateTimeField';
import { useAuth } from '@/providers/AuthProvider';
import { useSync } from '@/providers/SyncProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import { buildReportData, isReportEmpty, totalCalories, weekRange } from '@/features/reports/reportData';
import { exportMarkdown, exportPdf, shareFile } from '@/features/reports/export';
import { analyzeDateRange, generateWeeklyReportAnalysis } from '@/services/ai';
import { saveRecommendation } from '@/database/repositories/aiRepo';
import { getRecentSessions } from '@/database/repositories/workoutRepo';
import { formatCalories } from '@/utils/calories';
import { RECOVERY_LABEL_TEXT } from '@/utils/fatigue';
import {
  addDays,
  currentWeekStart,
  formatRange,
  localDateOf,
  parseLocalDate,
  todayLocalDate,
} from '@/utils/date';
import { formatHoursMinutes, formatVolume, pluralize, trimNumber } from '@/utils/format';
import { tapMedium } from '@/utils/haptics';

type Preset = 'this_week' | 'last_week' | 'custom';

const PRESETS: { value: Preset; label: string }[] = [
  { value: 'this_week', label: 'This week' },
  { value: 'last_week', label: 'Last week' },
  { value: 'custom', label: 'Custom' },
];

export default function Reports() {
  const router = useRouter();
  const { userId } = useAuth();
  const { online } = useSync();
  const { show } = useToast();

  const [preset, setPreset] = useState<Preset>('this_week');
  const [customStart, setCustomStart] = useState(() => parseLocalDate(addDays(todayLocalDate(), -27)));
  const [customEnd, setCustomEnd] = useState(() => parseLocalDate(todayLocalDate()));

  const [report, setReport] = useState<ReportData | null>(null);
  const [generating, setGenerating] = useState(false);
  const [exporting, setExporting] = useState<'md' | 'pdf' | null>(null);
  const [includeAI, setIncludeAI] = useState(true);

  const history = useAsyncData(
    useCallback(async () => {
      if (!userId) return null;
      const sessions = await getRecentSessions(userId, 5);
      return { sessions };
    }, [userId]),
  );

  const range = resolveRange(preset, customStart, customEnd);

  const generate = async () => {
    if (!userId) return;
    setGenerating(true);
    try {
      let ai: NarrativeAnalysis | null = null;
      let reason: string | null = null;

      if (!includeAI) {
        reason = 'AI analysis was not requested for this report.';
      } else if (!online) {
        reason = 'The device was offline, so AI analysis could not be requested.';
      } else {
        const result =
          preset === 'custom'
            ? await analyzeDateRange(range.start, range.end)
            : await generateWeeklyReportAnalysis(range.start);
        if (result.ok) {
          ai = result.data;
          await saveRecommendation({
            userId,
            type: preset === 'custom' ? 'range_report' : 'weekly_report',
            payload: result.data,
          });
        } else {
          reason = result.message;
        }
      }

      const data = await buildReportData({
        userId,
        range,
        ai,
        aiUnavailableReason: reason,
      });
      setReport(data);
      tapMedium();
    } finally {
      setGenerating(false);
    }
  };

  const doExport = async (format: 'md' | 'pdf') => {
    if (!report) return;
    setExporting(format);
    try {
      const file = format === 'md' ? await exportMarkdown(report) : await exportPdf(report);
      const shared = await shareFile(file);
      if (!shared) {
        show({
          message: `Saved as ${file.fileName}. Sharing is unavailable on this device.`,
          tone: 'warning',
          icon: 'file',
          durationMs: 4000,
        });
      }
    } catch (error) {
      show({
        message: error instanceof Error ? error.message : 'Export failed.',
        tone: 'danger',
        icon: 'alert',
      });
    } finally {
      setExporting(null);
    }
  };

  if (!userId) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Row gap={spacing.md} align="center" style={styles.header}>
        <IconButton
          label="Back"
          onPress={() => router.back()}
          size={40}
          icon={<Icon name="chevronLeft" size={control.iconSm} color={palette.text} />}
        />
        <View style={styles.flex}>
          <AppText variant="overline" tone="accent" uppercase>
            Reports
          </AppText>
          <AppText variant="h3">Export your training</AppText>
        </View>
      </Row>

      <ScreenScroll>
        <SectionHeader title="Period" subtitle="A full week, or any range you choose" />
        <SegmentedControl options={PRESETS} value={preset} onChange={setPreset} />

        {preset === 'custom' && (
          <>
            <Gap size={spacing.lg} />
            <DateTimeField
              label="From"
              value={customStart}
              onChange={setCustomStart}
              maximumDate={customEnd}
            />
            <Gap size={spacing.md} />
            <DateTimeField
              label="To"
              value={customEnd}
              onChange={setCustomEnd}
              minimumDate={customStart}
            />
          </>
        )}

        <Gap size={spacing.md} />
        <Card tone="raised">
          <DetailRow label="Range" value={formatRange(range.start, range.end)} />
          <Divider />
          <DetailRow
            label="Days"
            value={String(
              1 +
                Math.round(
                  (parseLocalDate(range.end).getTime() - parseLocalDate(range.start).getTime()) /
                    86_400_000,
                ),
            )}
          />
        </Card>

        <Gap size={spacing.lg} />

        {/* --- AI toggle ------------------------------------- */}
        <Card tone={includeAI && online ? 'accent' : 'raised'}>
          <Row justify="space-between" align="center">
            <Row gap={spacing.md} align="center" style={styles.flex}>
              <Icon
                name="sparkles"
                size={20}
                color={includeAI && online ? palette.accent : palette.textMuted}
              />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">Include AI analysis</AppText>
                <AppText variant="caption" tone="faint">
                  {online
                    ? 'Gemini reads this period and writes observations with evidence.'
                    : 'Unavailable offline — the report will use recorded metrics only.'}
                </AppText>
              </View>
            </Row>
            <Button
              label={includeAI ? 'On' : 'Off'}
              onPress={() => setIncludeAI((value) => !value)}
              variant={includeAI ? 'primary' : 'secondary'}
              size="sm"
            />
          </Row>
        </Card>

        <Gap size={spacing.lg} />
        <Button
          label={report ? 'Regenerate report' : 'Generate report'}
          onPress={generate}
          loading={generating}
          fullWidth
          size="lg"
        />

        {generating && (
          <AppText variant="caption" tone="faint" center style={styles.gapTop}>
            Reading your logged sets, cardio, sleep and check-ins…
          </AppText>
        )}

        <Gap size={spacing.xl} />

        {/* --- Preview -------------------------------------- */}
        {!report ? (
          <EmptyState
            title="No report generated yet"
            message="Pick a period and generate. You will get a preview here, plus a Markdown document designed to paste into an LLM and a designed PDF."
            icon={<Icon name="file" size={24} color={palette.textFaint} />}
          />
        ) : isReportEmpty(report) ? (
          <Card tone="raised">
            <Row gap={spacing.md} align="flex-start">
              <Icon name="info" size={20} color={palette.warning} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong">Nothing recorded in this period</AppText>
                <AppText variant="small" tone="muted" style={styles.gapTop}>
                  There are no logged sets, cardio, sleep records or check-ins
                  between {report.range.start} and {report.range.end}. You can
                  still export it — every section will read &quot;Not
                  recorded&quot; rather than show invented numbers.
                </AppText>
              </View>
            </Row>
          </Card>
        ) : (
          <>
            <SectionHeader
              title="Preview"
              subtitle={formatRange(report.range.start, report.range.end)}
            />

            <Row gap={spacing.md}>
              <StatTile
                label="Workouts"
                value={String(report.sessionsCompleted)}
                detail={`of ${report.sessionsPlanned} planned`}
                size="sm"
              />
              <StatTile
                label="Sets"
                value={String(report.totals.setCount)}
                detail={`${report.totals.totalReps} reps`}
                size="sm"
              />
              <StatTile
                label="Volume"
                value={formatVolume(report.totals.volumeKg)}
                detail="load × reps"
                size="sm"
              />
            </Row>

            <Gap size={spacing.md} />
            <Card tone="default">
              <DetailRow
                label="Body weight"
                value={
                  report.startWeightKg != null && report.endWeightKg != null
                    ? `${trimNumber(report.startWeightKg, 1)} → ${trimNumber(report.endWeightKg, 1)} kg`
                    : 'Not recorded'
                }
              />
              <Divider />
              <DetailRow label="Records set" value={String(report.prs.length)} />
              <Divider />
              <DetailRow
                label="Cardio"
                value={
                  report.cardio.durationSeconds > 0
                    ? `${formatHoursMinutes(report.cardio.durationSeconds / 60)} · ${trimNumber(report.cardio.distanceKm, 2)} km`
                    : 'Not recorded'
                }
              />
              <Divider />
              <DetailRow
                label="Sleep average"
                value={
                  report.averageSleepMinutes == null
                    ? 'Not recorded'
                    : `${formatHoursMinutes(report.averageSleepMinutes)} over ${report.sleep.length} ${pluralize(report.sleep.length, 'night')}`
                }
              />
              <Divider />
              <DetailRow label="Energy (estimated)" value={formatCalories(totalCalories(report))} />
              <Divider />
              <DetailRow label="Recovery" value={RECOVERY_LABEL_TEXT[report.recovery.label]} />
            </Card>

            <Gap size={spacing.lg} />

            {report.ai ? (
              <Card tone="accent">
                <Row gap={spacing.md} align="flex-start">
                  <Icon name="sparkles" size={18} color={palette.accent} />
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">AI analysis included</AppText>
                    <AppText variant="small" tone="muted" style={styles.gapTop}>
                      {report.ai.summary}
                    </AppText>
                    <Badge label={report.ai.model} style={styles.gapTop} />
                  </View>
                </Row>
              </Card>
            ) : (
              <Card tone="raised">
                <Row gap={spacing.md} align="flex-start">
                  <Icon name="info" size={18} color={palette.warning} />
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong">AI insights unavailable</AppText>
                    <AppText variant="small" tone="muted" style={styles.gapTop}>
                      {report.aiUnavailableReason ?? 'Not requested.'} The report
                      is complete and states this in both exports.
                    </AppText>
                  </View>
                </Row>
              </Card>
            )}

            <Gap size={spacing.xl} />
            <SectionHeader title="Export" subtitle="Both formats contain the same data" />

            <Card tone="default">
              <Row gap={spacing.md} align="flex-start">
                <Icon name="file" size={20} color={palette.accent} />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">Markdown for an LLM</AppText>
                  <AppText variant="caption" tone="faint" style={styles.gapTop}>
                    Structured tables, units, measurement conventions and
                    suggested questions. Paste it into ChatGPT, Gemini or Claude
                    to get analysis of your own progression.
                  </AppText>
                  <Button
                    label="Export Markdown"
                    onPress={() => void doExport('md')}
                    loading={exporting === 'md'}
                    size="sm"
                    style={styles.gapTopLarge}
                  />
                </View>
              </Row>
            </Card>

            <Gap size={spacing.md} />

            <Card tone="default">
              <Row gap={spacing.md} align="flex-start">
                <Icon name="download" size={20} color={palette.gold} />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">Designed PDF</AppText>
                  <AppText variant="caption" tone="faint" style={styles.gapTop}>
                    Cover page, charts, anatomy visuals and the full breakdown,
                    in the app&apos;s theme. Rendered on-device, so it works
                    offline.
                  </AppText>
                  <Button
                    label="Export PDF"
                    onPress={() => void doExport('pdf')}
                    loading={exporting === 'pdf'}
                    variant="gold"
                    size="sm"
                    style={styles.gapTopLarge}
                  />
                </View>
              </Row>
            </Card>
          </>
        )}

        {/* --- Recent sessions ---------------------------- */}
        {(history.data?.sessions.length ?? 0) > 0 && (
          <>
            <Gap size={spacing.xl} />
            <SectionHeader title="Recent sessions" subtitle="For reference" />
            <Card tone="raised" padded={false}>
              {history.data!.sessions.map((session, index) => (
                <View key={session.id}>
                  {index > 0 && <Divider />}
                  <View style={styles.sessionRow}>
                    <Row justify="space-between" align="center">
                      <AppText variant="small">{session.workout_date}</AppText>
                      <Badge
                        label={
                          session.completion_status === 'completed'
                            ? 'Completed'
                            : session.completion_status === 'in_progress'
                              ? 'In progress'
                              : 'Abandoned'
                        }
                        tone={session.completion_status === 'completed' ? 'success' : 'neutral'}
                      />
                    </Row>
                  </View>
                </View>
              ))}
            </Card>
          </>
        )}
      </ScreenScroll>
    </Screen>
  );
}

function resolveRange(
  preset: Preset,
  customStart: Date,
  customEnd: Date,
): { start: LocalDate; end: LocalDate } {
  if (preset === 'this_week') return weekRange(currentWeekStart());
  if (preset === 'last_week') return weekRange(addDays(currentWeekStart(), -7));

  const start = localDateOf(customStart);
  const end = localDateOf(customEnd);
  // Guard against an inverted range the pickers could still produce.
  return start <= end ? { start, end } : { start: end, end: start };
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
  gapTopLarge: { marginTop: spacing.md, alignSelf: 'flex-start' },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, paddingTop: spacing.sm },
  sessionRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
});
