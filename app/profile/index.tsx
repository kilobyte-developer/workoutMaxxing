/**
 * Profile and settings.
 *
 * Also the diagnostics screen: it shows exactly what is still waiting to
 * upload, per table, because "where did my workout go" is the question an
 * offline-first app has to be able to answer.
 */

import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Equipment, MuscleGroup } from '@/types';
import {
  APP_NAME,
  APP_SCHEME,
  APP_BUNDLE_ID,
  IS_SUPABASE_CONFIGURED,
} from '@/constants/config';
import { control, palette, spacing } from '@/constants/theme';
import { AppText } from '@/components/Text';
import { Button, IconButton } from '@/components/Button';
import { Card, Divider, Gap, Row, Screen, ScreenScroll } from '@/components/Surface';
import {
  Badge,
  DetailRow,
  Loading,
  SectionHeader,
  SyncBadge,
} from '@/components/Feedback';
import { Icon } from '@/components/Icon';
import {
  Chip,
  NumberStepper,
  SegmentedControl,
  TextField,
  ToggleRow,
} from '@/components/Inputs';
import { Sheet } from '@/components/Sheet';
import { ImageCreditsSheet } from '@/components/ImageCreditsSheet';
import { Avatar } from '../(tabs)/community';
import { useAuth } from '@/providers/AuthProvider';
import { useSync } from '@/providers/SyncProvider';
import { useToast } from '@/providers/ToastProvider';
import { useAsyncData } from '@/hooks/useAsyncData';
import {
  createCustomExercise,
  getCustomExercises,
} from '@/database/repositories/customExerciseRepo';
import { clearPromptMarkers } from '@/features/prompts/prompts';
import {
  describeSchedule,
  getPermissionStatus,
  getScheduledReminders,
  requestPermission,
  scheduleWeeklyPlanningReminder,
  WEEKLY_REMINDER_BODY,
  WEEKLY_REMINDER_TITLE,
} from '@/services/notifications';
import { MUSCLE_GROUPS, EQUIPMENT_LABELS } from '@/constants/muscles';
import { BUNDLED_EXERCISES } from '@/data/exerciseCatalog';
import { describeStatus } from '@/database/sync/syncEngine';
import { deviceTimezone, formatLongDate, localDateOf } from '@/utils/date';
import { pluralize } from '@/utils/format';
import { tapMedium } from '@/utils/haptics';

const WEEKDAYS = [
  { value: '1', label: 'Sun' },
  { value: '2', label: 'Mon' },
  { value: '6', label: 'Fri' },
  { value: '7', label: 'Sat' },
];

export default function ProfileScreen() {
  const router = useRouter();
  const { userId, profile, session, offlineGrace, signOut, saveProfile } = useAuth();
  const { status, syncNow, loadPendingBreakdown } = useSync();
  const { show } = useToast();

  const [signingOut, setSigningOut] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);

  const diagnostics = useAsyncData(
    useCallback(async () => {
      if (!userId) return null;
      const [pending, permission, scheduled, custom] = await Promise.all([
        loadPendingBreakdown(),
        getPermissionStatus(),
        getScheduledReminders(),
        getCustomExercises(userId),
      ]);
      return { pending, permission, scheduled, custom };
    }, [userId, loadPendingBreakdown]),
  );

  if (!userId || !profile) {
    return (
      <Screen>
        <Loading message="Loading your profile" />
      </Screen>
    );
  }

  const handleSync = async () => {
    setSyncing(true);
    try {
      const result = await syncNow();
      if (result.skipped) {
        show({ message: 'Nothing to sync right now.', tone: 'neutral' });
      } else if (result.error) {
        show({ message: result.error, tone: 'danger', icon: 'alert', durationMs: 4000 });
      } else {
        show({
          message: `Synced ${result.pushed} up, ${result.pulled} down.`,
          tone: 'success',
          icon: 'check',
        });
      }
      await diagnostics.reload();
    } finally {
      setSyncing(false);
    }
  };

  const handleNotificationPermission = async () => {
    const outcome = await requestPermission();
    if (outcome === 'granted') {
      await scheduleWeeklyPlanningReminder({
        weekday: profile.reminder_weekday,
        hour: profile.reminder_hour,
        minute: profile.reminder_minute,
      });
      show({ message: 'Weekly reminder scheduled', tone: 'success', icon: 'bell' });
    } else {
      show({
        message: 'Notifications are off. Enable them in Android settings to get the reminder.',
        tone: 'warning',
        icon: 'alert',
        durationMs: 4500,
      });
    }
    await diagnostics.reload();
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      router.replace('/(auth)/sign-in');
    } finally {
      setSigningOut(false);
    }
  };

  const pending = diagnostics.data?.pending ?? [];
  const totalPending = pending.reduce((sum, row) => sum + row.count, 0);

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
            Profile
          </AppText>
          <AppText variant="h3">Settings</AppText>
        </View>
      </Row>

      <ScreenScroll>
        {/* --- Identity -------------------------------------- */}
        <Card tone="default">
          <Row gap={spacing.lg} align="center">
            <Avatar uri={profile.avatar_url} size={64} />
            <View style={styles.flex}>
              <AppText variant="h3" numberOfLines={1}>
                {profile.display_name ?? 'Athlete'}
              </AppText>
              <AppText variant="small" tone="muted" numberOfLines={1}>
                {profile.email ?? 'No email on record'}
              </AppText>
              <AppText variant="caption" tone="faint">
                Joined {formatLongDate(localDateOf(profile.created_at))}
              </AppText>
            </View>
          </Row>

          {offlineGrace && (
            <>
              <Gap size={spacing.md} />
              <Badge label="Signed in offline — reconnect to sync" tone="warning" />
            </>
          )}
        </Card>

        <Gap size={spacing.xl} />

        {/* --- Sync ----------------------------------------- */}
        <SectionHeader
          title="Synchronisation"
          action={<SyncBadge status={status} />}
        />
        <Card tone={status.kind === 'failed' ? 'danger' : 'raised'}>
          <AppText variant="small" tone="muted">
            {describeStatus(status).detail}
          </AppText>

          {totalPending > 0 && (
            <>
              <Gap size={spacing.md} />
              <AppText variant="overline" tone="muted" uppercase>
                Waiting to upload
              </AppText>
              <Gap size={spacing.xs} />
              {pending.map((row) => (
                <DetailRow
                  key={row.entity}
                  label={row.entity.replace(/_/g, ' ')}
                  value={`${row.count} ${pluralize(row.count, 'change')}`}
                />
              ))}
            </>
          )}

          <Gap size={spacing.md} />
          <Button
            label="Sync now"
            onPress={handleSync}
            loading={syncing}
            variant="secondary"
            fullWidth
            icon={<Icon name="sync" size={15} color={palette.text} />}
          />
          {!IS_SUPABASE_CONFIGURED && (
            <AppText variant="caption" tone="warning" style={styles.gapTop}>
              Supabase is not configured, so nothing can upload. Everything is
              still saved on this device.
            </AppText>
          )}
        </Card>

        <Gap size={spacing.xl} />

        {/* --- Units ---------------------------------------- */}
        <SectionHeader title="Preferences" />
        <Card tone="default">
          <AppText variant="overline" tone="muted" uppercase>
            Weight unit
          </AppText>
          <Gap size={spacing.xs} />
          <SegmentedControl
            options={[
              { value: 'kg', label: 'Kilograms' },
              { value: 'lb', label: 'Pounds' },
            ]}
            value={profile.weight_unit}
            onChange={(value) => {
              void saveProfile({ weight_unit: value });
              tapMedium();
            }}
          />
          <AppText variant="caption" tone="faint" style={styles.gapTop}>
            Weights are always stored in kilograms; this only changes how they
            are displayed, so switching never alters your history.
          </AppText>

          <Divider style={styles.divider} />

          <DetailRow label="Timezone" value={profile.timezone || deviceTimezone()} />
          {profile.timezone !== deviceTimezone() && (
            <Button
              label={`Update to ${deviceTimezone()}`}
              onPress={() => void saveProfile({ timezone: deviceTimezone() })}
              variant="ghost"
              size="sm"
            />
          )}
        </Card>

        <Gap size={spacing.xl} />

        {/* --- Reminder ------------------------------------- */}
        <SectionHeader title="Weekly planning reminder" />
        <Card tone="default">
          <Row justify="space-between" align="center">
            <View style={styles.flex}>
              <AppText variant="bodyStrong">
                {describeSchedule({
                  weekday: profile.reminder_weekday,
                  hour: profile.reminder_hour,
                  minute: profile.reminder_minute,
                })}
              </AppText>
              <AppText variant="caption" tone="faint">
                &quot;{WEEKLY_REMINDER_TITLE} {WEEKLY_REMINDER_BODY}&quot;
              </AppText>
            </View>
            <Button label="Change" onPress={() => setReminderOpen(true)} variant="secondary" size="sm" />
          </Row>

          <Divider style={styles.divider} />

          {diagnostics.data?.permission === 'granted' ? (
            <Row gap={spacing.sm} align="center">
              <Icon name="check" size={16} color={palette.success} />
              <AppText variant="small" tone="success" style={styles.flex}>
                Notifications allowed ·{' '}
                {diagnostics.data.scheduled.length}{' '}
                {pluralize(diagnostics.data.scheduled.length, 'reminder')} scheduled
              </AppText>
            </Row>
          ) : (
            <>
              <Row gap={spacing.sm} align="center">
                <Icon name="alert" size={16} color={palette.warning} />
                <AppText variant="small" tone="warning" style={styles.flex}>
                  Notifications are not enabled, so the reminder cannot fire.
                </AppText>
              </Row>
              <Gap size={spacing.md} />
              <Button
                label="Enable notifications"
                onPress={handleNotificationPermission}
                size="sm"
                icon={<Icon name="bell" size={15} color={palette.onAccent} />}
              />
            </>
          )}
        </Card>

        <Gap size={spacing.xl} />

        {/* --- Community privacy --------------------------- */}
        <SectionHeader title="Community privacy" subtitle="Everything here is off by default" />
        <Card tone="default">
          <ToggleRow
            label="Public community profile"
            description="Share your display name and picture, and allow posts to appear in the feed."
            value={profile.community_visibility === 'public'}
            onChange={(value) =>
              void saveProfile({ community_visibility: value ? 'public' : 'private' })
            }
          />
          <Divider />
          <ToggleRow
            label="Offer to share completed workouts"
            description="Adds a share button to the workout summary. Nothing is posted without your confirmation."
            value={profile.share_workouts}
            onChange={(value) => void saveProfile({ share_workouts: value })}
            disabled={profile.community_visibility !== 'public'}
          />
          <Divider />
          <ToggleRow
            label="Offer to share weekly summaries"
            description="Same as above, for weekly progress posts."
            value={profile.share_weekly_summary}
            onChange={(value) => void saveProfile({ share_weekly_summary: value })}
            disabled={profile.community_visibility !== 'public'}
          />
          <Divider />
          <ToggleRow
            label="Include body measurements in shared posts"
            description="Body weight and body fat are private by default, even on a public profile. This is a separate, explicit opt-in."
            value={profile.share_body_metrics}
            onChange={(value) => void saveProfile({ share_body_metrics: value })}
            disabled={profile.community_visibility !== 'public'}
          />

          <Gap size={spacing.md} />
          <AppText variant="caption" tone="faint">
            Sleep records, full workout history and your email address are never
            shared, in any configuration. Switching back to a private profile
            turns all of these off.
          </AppText>
        </Card>

        <Gap size={spacing.xl} />

        {/* --- Custom exercises --------------------------- */}
        <SectionHeader
          title="Custom exercises"
          subtitle={`${diagnostics.data?.custom.length ?? 0} of your own`}
          action={
            <Button label="Add" onPress={() => setCustomOpen(true)} variant="secondary" size="sm" />
          }
        />
        {(diagnostics.data?.custom.length ?? 0) > 0 ? (
          <Card tone="raised">
            {diagnostics.data!.custom.map((exercise) => (
              <DetailRow
                key={exercise.id}
                label={exercise.name}
                value={EQUIPMENT_LABELS[exercise.equipment] ?? exercise.equipment}
              />
            ))}
          </Card>
        ) : (
          <Card tone="raised">
            <AppText variant="small" tone="muted">
              {`The catalogue has ${BUNDLED_EXERCISES.length} exercises. Add your own if your gym has something specific — historical records are never affected.`}
            </AppText>
          </Card>
        )}

        <Gap size={spacing.xl} />

        {/* --- Check-ins ---------------------------------- */}
        <SectionHeader title="Check-ins" />
        <Card tone="raised">
          <AppText variant="small" tone="muted">
            The sleep check-in appears before your first set each day, and the
            body-weight check-in before you plan a new week. Both are skippable.
          </AppText>
          <Gap size={spacing.md} />
          <Button
            label="Ask me again"
            onPress={async () => {
              await clearPromptMarkers();
              show({ message: 'Check-ins will be offered again.', tone: 'neutral' });
            }}
            variant="ghost"
            size="sm"
          />
        </Card>

        <Gap size={spacing.xl} />

        {/* --- About -------------------------------------- */}
        <SectionHeader title="About" />
        <Card tone="raised">
          <DetailRow label="App" value={APP_NAME} />
          <Divider />
          <DetailRow label="Identifier" value={APP_BUNDLE_ID} />
          <Divider />
          <DetailRow label="Deep link scheme" value={`${APP_SCHEME}://`} />
          <Divider />
          <DetailRow
            label="Backend"
            value={IS_SUPABASE_CONFIGURED ? 'Supabase configured' : 'Not configured'}
          />
          <Divider />
          <DetailRow label="Session" value={session ? 'Active' : offlineGrace ? 'Cached' : 'None'} />
          <Gap size={spacing.md} />
          <Button
            label="Image credits"
            onPress={() => setCreditsOpen(true)}
            variant="ghost"
            size="sm"
          />
        </Card>

        <Gap size={spacing.xxl} />

        <Button
          label="Sign out"
          onPress={handleSignOut}
          loading={signingOut}
          variant="danger"
          fullWidth
          icon={<Icon name="logout" size={15} color={palette.danger} />}
        />
        <AppText variant="caption" tone="faint" center style={styles.gapTop}>
          Signing out clears this device&apos;s local copy of your records.
          {totalPending > 0
            ? ` You have ${totalPending} ${pluralize(totalPending, 'change')} that has not uploaded yet — sync first to keep it.`
            : ''}
        </AppText>
      </ScreenScroll>

      {/* --- Reminder editor -------------------------- */}
      <ReminderSheet
        visible={reminderOpen}
        onClose={() => setReminderOpen(false)}
        weekday={profile.reminder_weekday}
        hour={profile.reminder_hour}
        minute={profile.reminder_minute}
        onSave={async (next) => {
          await saveProfile({
            reminder_weekday: next.weekday,
            reminder_hour: next.hour,
            reminder_minute: next.minute,
          });
          const result = await scheduleWeeklyPlanningReminder(next);
          show({
            message: result.scheduled
              ? `Reminder set for ${describeSchedule(next)}`
              : (result.reason ?? 'Reminder saved but not scheduled.'),
            tone: result.scheduled ? 'success' : 'warning',
            icon: 'bell',
          });
          setReminderOpen(false);
          await diagnostics.reload();
        }}
      />

      <ImageCreditsSheet visible={creditsOpen} onClose={() => setCreditsOpen(false)} />

      {/* --- Custom exercise ------------------------- */}
      <CustomExerciseSheet
        visible={customOpen}
        onClose={() => setCustomOpen(false)}
        onCreate={async (input) => {
          await createCustomExercise({ userId, ...input });
          show({ message: `${input.name} added to your catalogue`, tone: 'success', icon: 'check' });
          setCustomOpen(false);
          await diagnostics.reload();
        }}
      />
    </Screen>
  );
}

/* ------------------------------------------------------------------ */

function ReminderSheet({
  visible,
  onClose,
  weekday,
  hour,
  minute,
  onSave,
}: {
  visible: boolean;
  onClose: () => void;
  weekday: number;
  hour: number;
  minute: number;
  onSave: (next: { weekday: number; hour: number; minute: number }) => Promise<void>;
}) {
  const [day, setDay] = useState(String(weekday));
  const [h, setH] = useState(hour);
  const [m, setM] = useState(minute);
  const [saving, setSaving] = useState(false);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Reminder time"
      subtitle="When to nudge you to plan the coming week"
      footer={
        <Button
          label="Save reminder"
          onPress={async () => {
            setSaving(true);
            try {
              await onSave({ weekday: Number(day), hour: h, minute: m });
            } finally {
              setSaving(false);
            }
          }}
          loading={saving}
          fullWidth
        />
      }
    >
      <View>
        <AppText variant="overline" tone="muted" uppercase style={styles.label}>
          Day
        </AppText>
        <SegmentedControl options={WEEKDAYS} value={day} onChange={setDay} />
      </View>

      <Row gap={spacing.md}>
        <NumberStepper
          label="Hour"
          value={h}
          onChange={setH}
          step={1}
          min={0}
          max={23}
          decimals={0}
          style={styles.flex}
        />
        <NumberStepper
          label="Minute"
          value={m}
          onChange={setM}
          step={5}
          min={0}
          max={55}
          decimals={0}
          style={styles.flex}
        />
      </Row>

      <AppText variant="caption" tone="faint">
        Fires at this local time every week, on the device, with no server
        involved. It keeps working offline.
      </AppText>
    </Sheet>
  );
}

function CustomExerciseSheet({
  visible,
  onClose,
  onCreate,
}: {
  visible: boolean;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    primaryMuscleGroup: MuscleGroup;
    equipment: Equipment;
  }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [group, setGroup] = useState<MuscleGroup>('chest');
  const [equipment, setEquipment] = useState<Equipment>('machine');
  const [saving, setSaving] = useState(false);

  const equipmentOptions: Equipment[] = [
    'barbell',
    'dumbbell',
    'cable',
    'machine',
    'bodyweight',
    'ez_bar',
    'smith_machine',
    'other',
  ];

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Add a custom exercise"
      subtitle="It behaves exactly like a bundled one"
      footer={
        <Button
          label="Add exercise"
          onPress={async () => {
            if (name.trim().length < 2) return;
            setSaving(true);
            try {
              await onCreate({ name, primaryMuscleGroup: group, equipment });
              setName('');
            } finally {
              setSaving(false);
            }
          }}
          disabled={name.trim().length < 2}
          loading={saving}
          fullWidth
        />
      }
    >
      <TextField
        label="Name"
        placeholder="Hammer Strength Iso Row"
        value={name}
        onChangeText={setName}
        maxLength={80}
      />

      <View>
        <AppText variant="overline" tone="muted" uppercase style={styles.label}>
          Primary muscle group
        </AppText>
        <Row gap={spacing.xs} wrap>
          {MUSCLE_GROUPS.map((entry) => (
            <Chip
              key={entry.id}
              label={entry.label}
              color={entry.color}
              selected={group === entry.id}
              onPress={() => setGroup(entry.id)}
            />
          ))}
        </Row>
      </View>

      <View>
        <AppText variant="overline" tone="muted" uppercase style={styles.label}>
          Equipment
        </AppText>
        <Row gap={spacing.xs} wrap>
          {equipmentOptions.map((option) => (
            <Chip
              key={option}
              label={EQUIPMENT_LABELS[option] ?? option}
              selected={equipment === option}
              onPress={() => setEquipment(option)}
            />
          ))}
        </Row>
      </View>

      <AppText variant="caption" tone="faint">
        Custom exercises use a mid-range MET value for calorie estimates and the
        generated anatomy figure for their muscle group.
      </AppText>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gapTop: { marginTop: spacing.xs },
  header: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, paddingTop: spacing.sm },
  divider: { marginVertical: spacing.lg },
  label: { marginBottom: spacing.xs },
});
