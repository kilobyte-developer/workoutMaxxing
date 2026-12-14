/**
 * Automatic step capture.
 *
 * The properties that matter here are about honesty rather than arithmetic:
 * a measured distance must never be replaced by an estimate, an estimate must
 * never be reported as measured, and "no source could tell us" must stay
 * distinguishable from "you did nothing". Those are the ways this feature
 * could quietly corrupt a training log, so they are what is tested.
 */

import type { CardioActivity } from '@/types';
import {
  estimateDistanceMeters,
  estimateStepsFromMeters,
  readSegment,
  STRIDE_METRES,
  stepSourceLabel,
  type StepCapability,
  type StepSource,
  type StepWindow,
} from '@/features/steps';

const START = new Date('2026-12-13T10:00:00.000Z');
const END = new Date('2026-12-13T10:30:00.000Z');

/** A source that answers with whatever it is given, once. */
const sourceReturning = (
  id: StepSource['id'],
  window: StepWindow | null,
): StepSource => ({
  id,
  isAvailable: async () => true,
  hasPermission: async () => true,
  requestPermission: async () => true,
  readWindow: async () => window,
});

const capability = (
  authority: StepSource | null,
  live: StepSource | null = null,
): StepCapability => ({ authority, live, needsPermission: false });

describe('stride estimation', () => {
  it('scales with the activity, because stride does', () => {
    expect(STRIDE_METRES.walking).toBeLessThan(STRIDE_METRES.jogging);
    expect(STRIDE_METRES.jogging).toBeLessThan(STRIDE_METRES.running);
  });

  it('converts steps to metres and back without drifting', () => {
    for (const activity of ['walking', 'jogging', 'running'] as CardioActivity[]) {
      const metres = estimateDistanceMeters(4000, activity);
      expect(estimateStepsFromMeters(metres, activity)).toBe(4000);
    }
  });

  it('treats no steps as no distance rather than as missing data', () => {
    expect(estimateDistanceMeters(0, 'walking')).toBe(0);
    expect(estimateDistanceMeters(-5, 'walking')).toBe(0);
    expect(estimateStepsFromMeters(0, 'running')).toBe(0);
  });
});

describe('reading a finished segment', () => {
  it('takes a measured distance over a derived one', async () => {
    const measuredMetres = 2500;
    const source = sourceReturning('health-connect', {
      steps: 3000,
      distanceMeters: measuredMetres,
      source: 'health-connect',
    });

    const reading = await readSegment(capability(source), START, END, 'walking');

    expect(reading).not.toBeNull();
    expect(reading!.distanceMeasured).toBe(true);
    expect(reading!.distanceKm).toBe(2.5);
    // 3000 walking steps would have estimated 2.16 km. The measurement wins.
    expect(reading!.distanceKm).not.toBe(2.16);
  });

  it('derives a distance when the source measured none, and says so', async () => {
    const source = sourceReturning('pedometer', {
      steps: 3000,
      distanceMeters: null,
      source: 'pedometer',
    });

    const reading = await readSegment(capability(source), START, END, 'walking');

    expect(reading!.distanceMeasured).toBe(false);
    expect(reading!.distanceKm).toBeCloseTo((3000 * STRIDE_METRES.walking) / 1000, 2);
  });

  it('falls back to the live source when the authority has nothing yet', async () => {
    const authority = sourceReturning('health-connect', null);
    const live = sourceReturning('pedometer', {
      steps: 1200,
      distanceMeters: null,
      source: 'pedometer',
    });

    const reading = await readSegment(capability(authority, live), START, END, 'walking');

    expect(reading!.source).toBe('pedometer');
    expect(reading!.steps).toBe(1200);
  });

  it('takes the higher step count when a provider has only flushed part of the window', async () => {
    // Samsung Health has written 12 of the 20 minutes walked; the pedometer
    // watched the whole thing because the screen stayed on.
    const laggingProvider = sourceReturning('health-connect', {
      steps: 1400,
      distanceMeters: 1000,
      source: 'health-connect',
    });
    const live = sourceReturning('pedometer', {
      steps: 2300,
      distanceMeters: null,
      source: 'pedometer',
    });

    const reading = await readSegment(capability(laggingProvider, live), START, END, 'walking');

    expect(reading!.steps).toBe(2300);
    expect(reading!.source).toBe('pedometer');
    // The provider's 1 km is clipped by the same lag as its step count, so it
    // is dropped wholesale rather than paired with the fuller step total.
    expect(reading!.distanceMeasured).toBe(false);
  });

  it('keeps the provider when it saw more than the screen did', async () => {
    // The ordinary case: phone in a pocket, so the pedometer saw almost none
    // of the walk and Health Connect saw all of it.
    const provider = sourceReturning('health-connect', {
      steps: 2400,
      distanceMeters: 1800,
      source: 'health-connect',
    });
    const live = sourceReturning('pedometer', {
      steps: 90,
      distanceMeters: null,
      source: 'pedometer',
    });

    const reading = await readSegment(capability(provider, live), START, END, 'walking');

    expect(reading!.steps).toBe(2400);
    expect(reading!.source).toBe('health-connect');
    expect(reading!.distanceMeasured).toBe(true);
    expect(reading!.distanceKm).toBe(1.8);
  });

  it('reports nothing rather than zero when no source can account for the window', async () => {
    const authority = sourceReturning('health-connect', null);
    const live = sourceReturning('pedometer', null);

    expect(await readSegment(capability(authority, live), START, END, 'walking')).toBeNull();
    expect(await readSegment(capability(null, null), START, END, 'walking')).toBeNull();
  });

  it('does not consult the same source twice when it fills both roles', async () => {
    let calls = 0;
    const both: StepSource = {
      ...sourceReturning('pedometer', null),
      readWindow: async () => {
        calls += 1;
        return null;
      },
    };

    await readSegment(capability(both, both), START, END, 'walking');

    expect(calls).toBe(1);
  });

  it('rounds distance to the precision the cardio form stores', async () => {
    const source = sourceReturning('health-connect', {
      steps: 1,
      distanceMeters: 1234.5678,
      source: 'health-connect',
    });

    const reading = await readSegment(capability(source), START, END, 'running');

    expect(reading!.distanceKm).toBe(1.23);
  });
});

describe('source labelling', () => {
  it('names both sources in terms a user would recognise', () => {
    expect(stepSourceLabel('health-connect')).toBe('Health Connect');
    expect(stepSourceLabel('pedometer')).toBe('Phone step counter');
  });
});
