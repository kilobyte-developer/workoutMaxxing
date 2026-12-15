/**
 * Cardio segmentation and calorie estimation.
 *
 * The property that matters: a session split into several activities is the
 * *sum of its segments*, estimated individually, and never re-estimated as one
 * generic activity. The worked example from the specification is asserted
 * directly.
 */

import type { CardioSegmentDraft } from '@/types';
import {
  DEFAULT_BODY_WEIGHT_KG,
  estimateCardioSegment,
  metForCardio,
  netCaloriesFromMet,
  speedKmh,
  sumCardioSegments,
} from '@/utils/calories';
import { formatPace } from '@/utils/format';

const BODY_WEIGHT = 80;

const segment = (
  activity: CardioSegmentDraft['activity_type'],
  minutes: number,
  distanceKm: number | null = null,
  environment: CardioSegmentDraft['environment'] = 'treadmill',
): CardioSegmentDraft => ({
  id: `${activity}-${minutes}-${distanceKm ?? 'none'}`,
  activity_type: activity,
  environment,
  duration_seconds: Math.round(minutes * 60),
  distance_km: distanceKm,
  steps: null,
});

describe('segment totals', () => {
  it('15 minutes jogging plus 15 minutes walking totals 30 minutes', () => {
    const totals = sumCardioSegments(
      [segment('jogging', 15), segment('walking', 15)],
      BODY_WEIGHT,
    );

    expect(totals.durationSeconds).toBe(30 * 60);
    expect(totals.byActivity.jogging.durationSeconds).toBe(15 * 60);
    expect(totals.byActivity.walking.durationSeconds).toBe(15 * 60);
    expect(totals.byActivity.running.durationSeconds).toBe(0);
  });

  it('matches the three-segment treadmill example', () => {
    // 10 min walk 0.8 km, 15 min jog 2 km, 5 min walk 0.3 km.
    const segments = [
      segment('walking', 10, 0.8),
      segment('jogging', 15, 2),
      segment('walking', 5, 0.3),
    ];
    const totals = sumCardioSegments(segments, BODY_WEIGHT);

    expect(totals.durationSeconds).toBe(30 * 60);
    expect(totals.distanceKm).toBeCloseTo(3.1, 5);
    expect(totals.byActivity.walking.durationSeconds).toBe(15 * 60);
    expect(totals.byActivity.walking.distanceKm).toBeCloseTo(1.1, 5);
    expect(totals.byActivity.jogging.distanceKm).toBeCloseTo(2, 5);
  });
});

describe('per-segment calories', () => {
  it('estimates each segment independently from its own activity and pace', () => {
    const walk = estimateCardioSegment(segment('walking', 10, 0.8), BODY_WEIGHT);
    const jog = estimateCardioSegment(segment('jogging', 15, 2), BODY_WEIGHT);

    // 0.8 km in 10 min = 4.8 km/h; 2 km in 15 min = 8 km/h.
    expect(walk.speedKmh).toBeCloseTo(4.8, 1);
    expect(jog.speedKmh).toBeCloseTo(8, 1);

    // Jogging at 8 km/h has a far higher MET than walking at 4.8 km/h, so the
    // two segments must not share an estimate.
    expect(jog.met).toBeGreaterThan(walk.met * 2);
    expect(jog.calories).toBeGreaterThan(walk.calories);
  });

  it('totals the sum of the segment estimates, with no double counting', () => {
    const segments = [
      segment('walking', 10, 0.8),
      segment('jogging', 15, 2),
      segment('walking', 5, 0.3),
    ];

    const individually = segments
      .map((entry) => estimateCardioSegment(entry, BODY_WEIGHT).calories)
      .reduce((sum, value) => sum + value, 0);

    const totals = sumCardioSegments(segments, BODY_WEIGHT);
    expect(totals.calories).toBeCloseTo(Math.round(individually * 10) / 10, 1);
  });

  it('is not equal to treating the whole session as one generic activity', () => {
    const segments = [segment('walking', 15, 1.2), segment('running', 15, 3)];
    const split = sumCardioSegments(segments, BODY_WEIGHT);

    // The same 30 minutes and 4.2 km, estimated as one running block.
    const lumped = estimateCardioSegment(segment('running', 30, 4.2), BODY_WEIGHT);

    expect(split.calories).not.toBeCloseTo(lumped.calories, 0);
    expect(split.calories).toBeLessThan(lumped.calories);
  });

  it('prefers a stored estimate so totals match what was saved', () => {
    const stored = [
      {
        activity_type: 'walking' as const,
        environment: 'treadmill' as const,
        duration_seconds: 600,
        distance_km: 0.8,
        estimated_calories: 42.5,
      },
    ];
    expect(sumCardioSegments(stored, BODY_WEIGHT).calories).toBe(42.5);
  });

  it('scales with body weight', () => {
    const light = estimateCardioSegment(segment('running', 20, 4), 60);
    const heavy = estimateCardioSegment(segment('running', 20, 4), 90);
    expect(heavy.calories).toBeGreaterThan(light.calories);
    expect(heavy.calories / light.calories).toBeCloseTo(90 / 60, 1);
  });

  it('falls back to a documented default body weight when none is recorded', () => {
    const unknown = estimateCardioSegment(segment('walking', 30, 2.4), 0);
    const explicit = estimateCardioSegment(segment('walking', 30, 2.4), DEFAULT_BODY_WEIGHT_KG);
    expect(unknown.calories).toBe(explicit.calories);
  });
});

describe('MET selection', () => {
  it('interpolates between table rows for walking', () => {
    const slow = metForCardio('walking', 'treadmill', 3.2);
    const brisk = metForCardio('walking', 'treadmill', 6.4);
    const middle = metForCardio('walking', 'treadmill', 4.8);
    expect(slow).toBeCloseTo(2.8, 2);
    expect(brisk).toBeCloseTo(5.0, 2);
    expect(middle).toBeGreaterThan(slow);
    expect(middle).toBeLessThan(brisk);
  });

  it('clamps outside the table rather than extrapolating without bound', () => {
    const absurd = metForCardio('running', 'outdoor', 400);
    const fastest = metForCardio('running', 'outdoor', 16.1);
    expect(absurd).toBe(fastest);

    const crawling = metForCardio('walking', 'treadmill', 0.2);
    expect(crawling).toBe(metForCardio('walking', 'treadmill', 3.2));
  });

  it('uses the activity default when no distance was recorded', () => {
    expect(metForCardio('walking', 'treadmill', null)).toBe(3.5);
    expect(metForCardio('jogging', 'outdoor', null)).toBe(7);
    expect(metForCardio('running', 'treadmill', null)).toBe(9.8);
  });

  it('treats treadmill and outdoor identically at matched speed', () => {
    // The Compendium does not separate them, so inventing a factor would be
    // false precision. Environment is recorded, not applied.
    expect(metForCardio('running', 'treadmill', 10)).toBe(metForCardio('running', 'outdoor', 10));
  });
});

describe('derived values', () => {
  it('computes speed only when both distance and duration are present', () => {
    expect(speedKmh(2, 900)).toBeCloseTo(8, 5);
    expect(speedKmh(null, 900)).toBeNull();
    expect(speedKmh(2, 0)).toBeNull();
    expect(speedKmh(0, 900)).toBeNull();
  });

  it('reports pace only when a distance was recorded', () => {
    expect(estimateCardioSegment(segment('running', 30, 5), BODY_WEIGHT).paceMinPerKm).toBeCloseTo(
      6,
      1,
    );
    expect(estimateCardioSegment(segment('running', 30), BODY_WEIGHT).paceMinPerKm).toBeNull();
  });

  it('keeps pace precise to the second, not to a tenth of a minute', () => {
    // 12:30 over 1.5 km is exactly 8:20 /km. Rounding the minutes to one
    // decimal first (8.3) used to display 8:18.
    const pace = estimateCardioSegment(segment('jogging', 12.5, 1.5), BODY_WEIGHT).paceMinPerKm;
    expect(formatPace(pace)).toBe('8:20 /km');
  });

  it('subtracts resting metabolism, so the figure is net of simply existing', () => {
    // 1 MET is rest; a net model returns 0 for it rather than a gross number.
    expect(netCaloriesFromMet(1, BODY_WEIGHT, 3600)).toBe(0);

    // ACSM: kcal/min = (MET - 1) x 3.5 x kg / 200.
    const expected = ((7 - 1) * 3.5 * BODY_WEIGHT * 30) / 200;
    expect(netCaloriesFromMet(7, BODY_WEIGHT, 30 * 60)).toBeCloseTo(expected, 5);
  });

  it('returns zero for empty or zero-length input', () => {
    expect(netCaloriesFromMet(9, BODY_WEIGHT, 0)).toBe(0);
    const empty = sumCardioSegments([], BODY_WEIGHT);
    expect(empty.calories).toBe(0);
    expect(empty.durationSeconds).toBe(0);
    expect(empty.distanceKm).toBe(0);
  });
});
