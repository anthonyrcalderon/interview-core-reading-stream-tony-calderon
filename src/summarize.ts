import { createCleaner } from './cleaner.ts';
import type { Config, Reading, WindowSummary } from './types.ts';

type Totals = { count: number; min: number; max: number; sum: number };

/**
 * Tier 1. Clean `readings` (given in arrival order) and summarize each
 * device's accepted readings per window. See "Rules" in the README.
 */
export function summarize(readings: Reading[], config: Config): WindowSummary[] {
  const cleaner = createCleaner(config);
  const devices = new Map<string, Map<number, Totals>>();

  for (const reading of readings) {
    if (!cleaner.accept(reading)) continue;

    const { deviceId, ts } = reading;
    const value = reading.value as number; // accepted readings always have a finite value
    const windowStart = Math.floor(ts / config.windowMs) * config.windowMs;

    let windows = devices.get(deviceId);
    if (!windows) devices.set(deviceId, (windows = new Map()));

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

  const summary: WindowSummary[] = [];
  for (const [deviceId, windows] of devices) {
    for (const [windowStart, { count, min, max, sum }] of windows) {
      summary.push({ deviceId, windowStart, count, min, max, avg: sum / count });
    }
  }
  return summary.sort(byDeviceThenWindow);
}

function byDeviceThenWindow(a: WindowSummary, b: WindowSummary): number {
  if (a.deviceId !== b.deviceId) return a.deviceId < b.deviceId ? -1 : 1;
  return a.windowStart - b.windowStart;
}
