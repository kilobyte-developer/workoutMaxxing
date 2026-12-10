/** Display formatters. Pure string work, no React Native imports. */

import type { WeightUnit } from '@/types';

export const KG_PER_LB = 0.45359237;

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

/** Convert a stored kg value into the user's preferred display unit. */
export function toDisplayWeight(kg: number, unit: WeightUnit): number {
  return unit === 'lb' ? kgToLb(kg) : kg;
}

/** Convert a value typed in the user's unit back into kg for storage. */
export function toStoredWeight(value: number, unit: WeightUnit): number {
  return unit === 'lb' ? lbToKg(value) : value;
}

/** Trim trailing `.0` while keeping genuine decimals. */
export function trimNumber(value: number, maxDecimals = 1): string {
  const rounded = Number(value.toFixed(maxDecimals));
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(maxDecimals);
}

export function formatWeight(kg: number, unit: WeightUnit = 'kg'): string {
  return `${trimNumber(toDisplayWeight(kg, unit))} ${unit}`;
}

/** Thousand separators, for volume and rep counts. */
export function formatCount(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

/** `12.4k kg` above 10 000, otherwise `8,400 kg`. */
export function formatVolume(kg: number, unit: WeightUnit = 'kg'): string {
  const value = toDisplayWeight(kg, unit);
  if (value >= 10_000) return `${trimNumber(value / 1000)}k ${unit}`;
  return `${formatCount(value)} ${unit}`;
}

/** `1h 24m`, `24m`, `45s`. Used for durations the user reads, not timers. */
export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) return `${safe}s`;
  const minutes = Math.floor(safe / 60);
  if (minutes < 60) {
    const rem = safe % 60;
    return rem === 0 ? `${minutes}m` : `${minutes}m ${rem}s`;
  }
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

/** `2h 05m` — fixed-width form for summary tables. */
export function formatHoursMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hours}h ${mins < 10 ? `0${mins}` : mins}m`;
}

/** `1:45` — monospaced countdown form for the rest timer. */
export function formatTimer(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? `0${secs}` : secs}`;
}

export function formatDistance(km: number): string {
  if (km <= 0) return '0 km';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${trimNumber(km, 2)} km`;
}

/** `6:40 /km` */
export function formatPace(minPerKm: number | null): string {
  if (minPerKm == null || !Number.isFinite(minPerKm) || minPerKm <= 0) return '—';
  const mins = Math.floor(minPerKm);
  const secs = Math.round((minPerKm - mins) * 60);
  const normalisedMins = secs === 60 ? mins + 1 : mins;
  const normalisedSecs = secs === 60 ? 0 : secs;
  return `${normalisedMins}:${normalisedSecs < 10 ? `0${normalisedSecs}` : normalisedSecs} /km`;
}

export function formatSpeed(kmh: number | null): string {
  if (kmh == null || !Number.isFinite(kmh) || kmh <= 0) return '—';
  return `${trimNumber(kmh, 1)} km/h`;
}

export function formatPercent(value: number | null, decimals = 1): string {
  if (value == null) return '—';
  return `${value.toFixed(decimals)}%`;
}

/** `+1.2 kg` / `−0.4 kg` with a true minus sign. */
export function formatDelta(value: number | null, unit: string, decimals = 1): string {
  if (value == null) return '—';
  const rounded = Number(value.toFixed(decimals));
  if (rounded === 0) return `0 ${unit}`;
  const sign = rounded > 0 ? '+' : '−';
  return `${sign}${Math.abs(rounded).toFixed(decimals)} ${unit}`;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? singular : (plural ?? `${singular}s`);
}

export function titleCase(value: string): string {
  return value
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

/** Clamp a number into a range, used by steppers and inputs. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Parse user text into a number, tolerating commas and empty input. */
export function parseNumber(input: string): number | null {
  if (input.trim() === '') return null;
  const normalised = input.replace(',', '.').replace(/[^\d.-]/g, '');
  const value = Number.parseFloat(normalised);
  return Number.isFinite(value) ? value : null;
}
