import type { Config, Reading, WindowSummary } from './types.ts';

type Totals = { count: number; min: number; max: number; sum: number };

/** One device's windows, keyed by `windowStart`. */
export type DeviceWindows = Map<number, Totals>;

/** Adds an accepted reading to its window, creating the window if needed. */
export function addToWindow(windows: DeviceWindows, reading: Reading, { windowMs }: Config): void {
  const value = reading.value as number; // accepted readings always have a finite value
  const windowStart = Math.floor(reading.ts / windowMs) * windowMs;

  const totals = windows.get(windowStart);
  if (!totals) {
    windows.set(windowStart, { count: 1, min: value, max: value, sum: value });
  } else {
    totals.count++;
    totals.min = Math.min(totals.min, value);
    totals.max = Math.max(totals.max, value);
    totals.sum += value;
  }
}

export function toSummary(deviceId: string, windowStart: number, totals: Totals): WindowSummary {
  const { count, min, max, sum } = totals;
  return { deviceId, windowStart, count, min, max, avg: sum / count };
}
