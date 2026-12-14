/**
 * Cardio session editor.
 *
 * One cardio session is a list of segments, each with its own activity type,
 * environment, duration and optional distance. Segments are edited as drafts
 * and committed together, so adding, changing and deleting before saving costs
 * nothing.
 *
 * Calories are estimated **per segment** from that segment's own activity and
 * derived speed. The session total is the sum of those estimates, which is why
 * a walk/jog/walk session is never re-estimated as one generic 30-minute
 * activity.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import type { CardioActivity, CardioEnvironment, CardioSegmentDraft } from '@/types';
import { control, palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton } from '@/components/Button';
import { Card, Divider, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import { Badge, EmptyState, Loading, SectionHeader, StatTile } from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import { NumberStepper, SegmentedControl } from '@/components/Inputs';
import { DistributionBar } from '@/components/charts/Charts';
import { useAuth } from '@/providers/AuthProvider';
import { useSync } from '@/providers/SyncProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import {
  getSegmentsForWorkout,
  newDraft,
  saveCardioSegments,
  toDrafts,
} from '@/database/repositories/cardioRepo';
import { getSession } from '@/database/repositories/workoutRepo';
import { getCurrentBodyWeightKg } from '@/database/repositories/checkinRepo';
import {
  estimateCardioSegment,
  formatCalories,
  sumCardioSegments,
} from '@/utils/calories';
import {
  formatCount,
  formatDistance,
  formatHoursMinutes,
  formatPace,
  formatSpeed,
  formatTimer,
  pluralize,
  trimNumber,
} from '@/utils/format';
import { tapLight, tapMedium } from '@/utils/haptics';
import { useStepRecorder, type StepRecorder } from '@/hooks/useStepRecorder';
import { stepSourceLabel, type SegmentReading } from '@/features/steps';

const ACTIVITY_OPTIONS: { value: CardioActivity; label: string }[] = [
  { value: 'walking', label: 'Walk' },
  { value: 'jogging', label: 'Jog' },
  { value: 'running', label: 'Run' },
];

const ENVIRONMENT_OPTIONS: { value: CardioEnvironment; label: string }[] = [
  { value: 'treadmill', label: 'Treadmill' },
  { value: 'outdoor', label: 'Outdoor' },
];

const ACTIVITY_COLOR: Record<CardioActivity, string> = {
  walking: palette.info,
  jogging: palette.gold,
  running: palette.danger,
};

export default function CardioEditor() {
  const params = useLocalSearchParams<{ session?: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const { userId } = useAuth();
  const { nudge } = useSync();
  const { show } = useToast();

  const sessionId = params.session ?? '';

  const [drafts, setDrafts] = useState<CardioSegmentDraft[] | null>(null);
  const [saving, setSaving] = useState(false);
  const recorder = useStepRecorder();
  const [lastReading, setLastReading] = useState<SegmentReading | null>(null);
  // What was actually stored, to diff against the drafts for the leave guard.
  const [storedSegments, setStoredSegments] = useState<CardioSegmentDraft[] | null>(null);
  // Guards the one-time seeding below against running again on re-fetch.
  const seededRef = useRef(false);
  // Set right before a deliberate exit (save or explicit discard) so the
  // beforeRemove guard below lets that pop through without re-prompting.
  const allowLeaveRef = useRef(false);

  const screen = useAsyncData(
    useCallback(async () => {
      if (!userId || !sessionId) return null;
      const [session, segments, bodyWeight] = await Promise.all([
        getSession(sessionId),
        getSegmentsForWorkout(sessionId),
        getCurrentBodyWeightKg(userId),
      ]);
      // Seed the editable drafts from what is stored, once.
      if (!seededRef.current) {
        seededRef.current = true;
        const seeded = toDrafts(segments);
        setStoredSegments(seeded);
        setDrafts(seeded);
      }
      return { session, bodyWeight, storedCount: segments.length };
    }, [userId, sessionId]),
    { refreshOnFocus: false },
  );

  const bodyWeight = screen.data?.bodyWeight ?? null;
  const list = drafts ?? [];

  const hasUnsavedChanges =
    drafts != null && JSON.stringify(drafts) !== JSON.stringify(storedSegments ?? []);

  // Leaving via the hardware back button or the swipe-back gesture bypasses
  // the header's back IconButton entirely, so without this listener any
  // segment added since opening the screen is silently discarded.
  useEffect(() => {
    // expo-router's useNavigation() types the event map generically and
    // doesn't expose the native-stack-specific "beforeRemove" event, so this
    // narrow cast describes just the shape this listener needs.
    const nav = navigation as unknown as {
      addListener: (
        type: 'beforeRemove',
        callback: (event: { preventDefault: () => void; data: { action: unknown } }) => void,
      ) => () => void;
      dispatch: (action: unknown) => void;
    };
    const unsubscribe = nav.addListener('beforeRemove', (event) => {
      if (allowLeaveRef.current || !hasUnsavedChanges) return;
      event.preventDefault();
      Alert.alert(
        list.length === 0 ? 'Discard changes?' : `Discard ${list.length} ${pluralize(list.length, 'segment')}?`,
        'You have unsaved cardio changes. Leaving now will discard them.',
        [
          { text: 'Keep editing', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => {
              allowLeaveRef.current = true;
              nav.dispatch(event.data.action);
            },
          },
        ],
      );
    });
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, hasUnsavedChanges]);

  const totals = useMemo(
    () => sumCardioSegments(drafts ?? [], bodyWeight ?? 0),
    [drafts, bodyWeight],
  );

  const update = (id: string, patch: Partial<CardioSegmentDraft>) => {
    setDrafts((current) =>
      (current ?? []).map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)),
    );
  };

  const add = () => {
    tapLight();
    setDrafts((current) => [...(current ?? []), newDraft()]);
  };

  const remove = (id: string) => {
    tapLight();
    setDrafts((current) => (current ?? []).filter((draft) => draft.id !== id));
  };

  /**
   * Turn a finished recording into a draft segment.
   *
   * The duration is always trustworthy — it is two clock readings — so a
   * segment is appended even when no step source could account for the
   * window. That case leaves the distance blank for the user to fill rather
   * than writing a zero that would quietly deflate their totals.
   */
  const finishRecording = async (
    activity: CardioActivity,
    environment: CardioEnvironment,
  ) => {
    const result = await recorder.stop();
    if (!result) return;
    const { durationSeconds, reading } = result;

    setDrafts((current) => [
      ...(current ?? []),
      {
        ...newDraft(activity, environment),
        duration_seconds: durationSeconds,
        distance_km: reading?.distanceKm ?? null,
        steps: reading?.steps ?? null,
      },
    ]);
    setLastReading(reading);
    tapMedium();

    show(
      reading
        ? {
            message: `${formatCount(reading.steps)} steps from ${stepSourceLabel(reading.source)}`,
            tone: 'success',
            icon: 'check',
          }
        : {
            message: 'Timed the segment, but no step data was available. Add the distance yourself.',
            tone: 'warning',
            icon: 'info',
          },
    );
  };

  const handleSave = async () => {
    const session = screen.data?.session;
    if (!session) return;
    setSaving(true);
    try {
      const result = await saveCardioSegments(session, list, bodyWeight);
      tapMedium();
      nudge();
      show({
        message:
          result.segments.length === 0
            ? 'Cardio removed'
            : `Cardio saved: ${formatHoursMinutes(result.totals.durationSeconds / 60)} · ${formatCalories(result.totals.calories)}`,
        tone: 'success',
        icon: 'activity',
      });
      allowLeaveRef.current = true;
      router.back();
    } finally {
      setSaving(false);
    }
  };

  if (screen.initialLoading || !userId) {
    return (
      <Screen>
        <Loading message="Opening cardio" />
      </Screen>
    );
  }

  if (!screen.data?.session) {
    return (
      <Screen>
        {/* The whole screen is this one state, so it sits in the middle of
            the viewport rather than at the top of an empty page. */}
        <ScreenScroll center>
          <EmptyState
            title="No workout session"
            message="Start today's workout first, then add cardio to it."
            actionLabel="Back"
            onAction={() => router.back()}
          />
        </ScreenScroll>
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
            Cardio
          </AppText>
          <AppText variant="h3">
            {list.length} {pluralize(list.length, 'segment')}
          </AppText>
        </View>
      </Row>

      <ScreenScroll>
        {bodyWeight == null && (
          <>
            <Card tone="raised">
              <Row gap={spacing.md} align="center">
                <Icon name="info" size={control.iconSm} color={palette.warning} />
                <AppText variant="caption" tone="muted" style={styles.flex}>
                  No body weight recorded yet, so calorie estimates use a 70 kg
                  default. Record a check-in for figures based on your own weight.
                </AppText>
              </Row>
            </Card>
            <Gap size={spacing.lg} />
          </>
        )}

        {/* --- Totals --------------------------------------- */}
        {list.length > 0 && (
          <>
            <Card tone="default" hero>
              <Row gap={spacing.md}>
                <View style={styles.flex}>
                  <AppText variant="overline" tone="accent" uppercase>
                    Total
                  </AppText>
                  <AppText variant="statLarge" numeric>
                    {formatHoursMinutes(totals.durationSeconds / 60)}
                  </AppText>
                  <AppText variant="small" tone="muted">
                    {formatDistance(totals.distanceKm)} · {formatCalories(totals.calories)}
                  </AppText>
                </View>
              </Row>

              <Gap size={spacing.md} />
              <DistributionBar
                segments={(['walking', 'jogging', 'running'] as const).map((activity) => ({
                  value: totals.byActivity[activity].durationSeconds,
                  color: ACTIVITY_COLOR[activity],
                  label: activity,
                }))}
              />
              <Row gap={spacing.md} wrap style={styles.legend}>
                {(['walking', 'jogging', 'running'] as const)
                  .filter((activity) => totals.byActivity[activity].durationSeconds > 0)
                  .map((activity) => (
                    <Row key={activity} gap={spacing.xs} align="center">
                      <View style={[styles.dot, { backgroundColor: ACTIVITY_COLOR[activity] }]} />
                      <AppText variant="caption" tone="muted">
                        {activity} {formatHoursMinutes(totals.byActivity[activity].durationSeconds / 60)}
                      </AppText>
                    </Row>
                  ))}
              </Row>
            </Card>

            <Gap size={spacing.md} />
            <Row gap={spacing.md}>
              <StatTile
                label="Distance"
                value={formatDistance(totals.distanceKm)}
                detail="where recorded"
                size="sm"
              />
              <StatTile
                label="Energy"
                value={formatCalories(totals.calories)}
                detail="sum of segments"
                size="sm"
              />
            </Row>
            <Gap size={spacing.xl} />
          </>
        )}

        {/* --- Record --------------------------------------- */}
        <RecorderCard recorder={recorder} lastReading={lastReading} onStop={finishRecording} />
        <Gap size={spacing.xl} />

        {/* --- Segments ------------------------------------- */}
        <SectionHeader
          title="Segments"
          subtitle="Split one session into as many activities as you did"
          action={
            <Button
              label="Add"
              onPress={add}
              size="sm"
              icon={<Icon name="plus" size={15} color={palette.onAccent} />}
            />
          }
        />

        {list.length === 0 ? (
          <EmptyState
            title="No cardio yet"
            message="Add a segment for each activity — for example 10 minutes of treadmill walking, then 15 minutes of jogging, then 5 minutes of walking."
            actionLabel="Add first segment"
            onAction={add}
            icon={<Icon name="activity" size={24} color={palette.textFaint} />}
          />
        ) : (
          <View style={styles.list}>
            {list.map((draft, index) => (
              <SegmentCard
                key={draft.id}
                index={index}
                draft={draft}
                bodyWeightKg={bodyWeight}
                onChange={(patch) => update(draft.id, patch)}
                onRemove={() => remove(draft.id)}
              />
            ))}
          </View>
        )}

        <Gap size={spacing.xxl} />

        <Button
          label={list.length === 0 ? 'Save (no cardio)' : `Save ${list.length} ${pluralize(list.length, 'segment')}`}
          onPress={handleSave}
          loading={saving}
          fullWidth
          size="lg"
        />
        <AppText variant="caption" tone="faint" center style={styles.gapTop}>
          Calorie figures are MET-based approximations using your body weight
          and each segment&apos;s own pace. They are not measurements.
        </AppText>
      </ScreenScroll>
    </Screen>
  );
}

function SegmentCard({
  index,
  draft,
  bodyWeightKg,
  onChange,
  onRemove,
}: {
  index: number;
  draft: CardioSegmentDraft;
  bodyWeightKg: number | null;
  onChange: (patch: Partial<CardioSegmentDraft>) => void;
  onRemove: () => void;
}) {
  const estimate = estimateCardioSegment(draft, bodyWeightKg ?? 0);
  const minutes = Math.floor(draft.duration_seconds / 60);
  const seconds = draft.duration_seconds % 60;
  const hasDistance = draft.distance_km != null && draft.distance_km > 0;

  return (
    <Card tone="default">
      <Row justify="space-between" align="center">
        <Row gap={spacing.sm} align="center">
          <View style={[styles.segmentIndex, { borderColor: ACTIVITY_COLOR[draft.activity_type] }]}>
            <AppText variant="caption" numeric>
              {index + 1}
            </AppText>
          </View>
          <AppText variant="bodyStrong">Segment {index + 1}</AppText>
        </Row>
        <IconButton
          label={`Delete segment ${index + 1}`}
          onPress={onRemove}
          tone="danger"
          size={34}
          icon={<Icon name="trash" size={14} color={palette.danger} />}
        />
      </Row>

      <Gap size={spacing.md} />
      <SegmentedControl
        options={ACTIVITY_OPTIONS}
        value={draft.activity_type}
        onChange={(value) => onChange({ activity_type: value })}
      />

      <Gap size={spacing.sm} />
      <SegmentedControl
        options={ENVIRONMENT_OPTIONS}
        value={draft.environment}
        onChange={(value) => onChange({ environment: value })}
      />

      <Gap size={spacing.lg} />
      <Row gap={spacing.md}>
        <NumberStepper
          label="Minutes"
          value={minutes}
          onChange={(value) => onChange({ duration_seconds: value * 60 + seconds })}
          step={1}
          min={0}
          max={600}
          decimals={0}
          style={styles.flex}
        />
        <NumberStepper
          label="Seconds"
          value={seconds}
          onChange={(value) => onChange({ duration_seconds: minutes * 60 + value })}
          step={15}
          min={0}
          max={59}
          decimals={0}
          style={styles.flex}
        />
      </Row>

      <Gap size={spacing.md} />
      {hasDistance ? (
        <>
          <NumberStepper
            label="Distance (km)"
            value={draft.distance_km ?? 0}
            onChange={(value) => onChange({ distance_km: value })}
            step={0.1}
            min={0}
            max={100}
            decimals={2}
            suffix="km"
          />
          <Button
            label="Remove distance"
            onPress={() => onChange({ distance_km: null })}
            variant="ghost"
            size="sm"
            style={styles.gapTop}
          />
        </>
      ) : (
        <Button
          label="Add distance"
          onPress={() => onChange({ distance_km: 1 })}
          variant="secondary"
          size="sm"
        />
      )}

      <Divider style={styles.segmentDivider} />

      <Row justify="space-between" align="center" wrap gap={spacing.md}>
        <View>
          <AppText variant="caption" tone="faint" uppercase>
            Estimated
          </AppText>
          <AppText variant="statSmall" tone="accent">
            {formatCalories(estimate.calories)}
          </AppText>
        </View>
        <View style={styles.segmentMeta}>
          <Badge label={`MET ${trimNumber(estimate.met, 1)}`} />
          {estimate.speedKmh != null && <Badge label={formatSpeed(estimate.speedKmh)} />}
          {estimate.paceMinPerKm != null && <Badge label={formatPace(estimate.paceMinPerKm)} />}
        </View>
      </Row>

      {!hasDistance && (
        <AppText variant="caption" tone="faint" style={styles.gapTop}>
          Without a distance the estimate uses the standard pace for{' '}
          {draft.activity_type}. Add a distance for a pace-specific figure.
        </AppText>
      )}
    </Card>
  );
}

/**
 * Record a segment from the phone instead of typing one.
 *
 * Three states, and the card is the same height in each so starting and
 * stopping does not shift the page under the user's thumb:
 *
 * - **Unavailable** — nothing on this phone can count steps, or access has
 *   not been granted. Says which, offers the prompt, and otherwise keeps out
 *   of the way: manual entry below still works and is not disparaged.
 * - **Idle** — pick the activity and environment, press start.
 * - **Recording** — elapsed time is the hero, with the live step count beside
 *   it. The live number is explicitly labelled as provisional, because on a
 *   phone with Health Connect the saved figure will be higher than whatever
 *   the screen last managed to see.
 */
function RecorderCard({
  recorder,
  lastReading,
  onStop,
}: {
  recorder: StepRecorder;
  lastReading: SegmentReading | null;
  onStop: (activity: CardioActivity, environment: CardioEnvironment) => void;
}) {
  const [activity, setActivity] = useState<CardioActivity>('walking');
  const [environment, setEnvironment] = useState<CardioEnvironment>('outdoor');
  const { capability, recording, elapsedSeconds, liveSteps, finishing } = recorder;

  // Still probing. Renders nothing rather than flashing an "unavailable"
  // card that would be wrong a few hundred milliseconds later.
  if (!capability) return null;

  if (!capability.authority) {
    return (
      <Card tone="raised">
        <Row gap={spacing.md} align="center">
          <Icon name="activity" size={control.iconSm} color={palette.textFaint} />
          <View style={styles.flex}>
            <AppText variant="small">Automatic recording unavailable</AppText>
            <AppText variant="caption" tone="faint" style={styles.gapTop}>
              {capability.needsPermission
                ? 'This phone can count your steps, but has not been given access yet.'
                : 'Nothing on this phone is recording steps. Add segments by hand below.'}
            </AppText>
          </View>
        </Row>
        {capability.needsPermission && (
          <Button
            label="Allow step access"
            onPress={recorder.requestAccess}
            variant="secondary"
            fullWidth
            style={styles.recorderAction}
          />
        )}
      </Card>
    );
  }

  if (recording) {
    return (
      <Card tone="accent">
        <Row justify="space-between" align="flex-start">
          <AppText variant="overline" tone="accent" uppercase>
            Recording
          </AppText>
          <AppText variant="caption" tone="muted" uppercase>
            {activity} · {environment}
          </AppText>
        </Row>

        <Row gap={spacing.lg} align="flex-end" style={styles.gapTop}>
          <View style={styles.flex}>
            <AppText variant="statLarge" numeric>
              {formatTimer(elapsedSeconds)}
            </AppText>
            <AppText variant="caption" tone="faint">
              elapsed
            </AppText>
          </View>
          {capability.live && (
            <View>
              <AppText variant="stat" numeric>
                {formatCount(liveSteps)}
              </AppText>
              <AppText variant="caption" tone="faint">
                steps so far
              </AppText>
            </View>
          )}
        </Row>

        {capability.authority.id === 'health-connect' && (
          <AppText variant="caption" tone="faint" style={styles.recorderNote}>
            Keep walking with the phone anywhere — the saved total comes from
            Health Connect, so it counts while the screen is off.
          </AppText>
        )}

        <Button
          label={finishing ? 'Finishing…' : 'Stop and add segment'}
          onPress={() => onStop(activity, environment)}
          disabled={finishing}
          fullWidth
          icon={<Icon name="check" size={15} color={palette.onAccent} />}
          style={styles.recorderAction}
        />
      </Card>
    );
  }

  return (
    <Card tone="raised">
      <Row justify="space-between" align="center">
        <AppText variant="small">Record a segment</AppText>
        <AppText variant="caption" tone="faint">
          {stepSourceLabel(capability.authority.id)}
        </AppText>
      </Row>

      {lastReading && (
        <AppText variant="caption" tone="muted" style={styles.gapTop}>
          Last: {formatCount(lastReading.steps)} steps ·{' '}
          {formatDistance(lastReading.distanceKm)}
          {lastReading.distanceMeasured ? ' measured' : ' estimated from stride'}
        </AppText>
      )}

      <Gap size={spacing.md} />
      <SegmentedControl
        options={ACTIVITY_OPTIONS}
        value={activity}
        onChange={setActivity}
      />
      <Gap size={spacing.sm} />
      <SegmentedControl
        options={ENVIRONMENT_OPTIONS}
        value={environment}
        onChange={setEnvironment}
      />

      <Button
        label="Start recording"
        onPress={() => {
          tapMedium();
          recorder.start(activity, environment);
        }}
        fullWidth
        icon={<Icon name="activity" size={15} color={palette.onAccent} />}
        style={styles.recorderAction}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, paddingTop: spacing.sm },
  list: { gap: spacing.md },
  legend: { marginTop: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  segmentIndex: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recorderAction: { marginTop: spacing.lg },
  recorderNote: { marginTop: spacing.md },
  segmentDivider: { marginVertical: spacing.lg },
  segmentMeta: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap', justifyContent: 'flex-end' },
});
