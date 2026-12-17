import { createCleaner } from './cleaner.ts';
import type { Config, Reading, WindowSummary } from './types.ts';
import { addToWindow, toSummary, type DeviceWindows } from './windows.ts';

/**
 * Tier 1. Clean `readings` (given in arrival order) and summarize each
 * device's accepted readings per window. See "Rules" in the README.
 */
export function summarize(readings: Reading[], config: Config): WindowSummary[] {
  const cleaner = createCleaner(config);
  const devices = new Map<string, DeviceWindows>();

  for (const reading of readings) {
    if (!cleaner.accept(reading)) continue;

    let windows = devices.get(reading.deviceId);
    if (!windows) devices.set(reading.deviceId, (windows = new Map()));
    addToWindow(windows, reading, config);
  }

  const summary: WindowSummary[] = [];
  for (const [deviceId, windows] of devices) {
    for (const [windowStart, totals] of windows) summary.push(toSummary(deviceId, windowStart, totals));
  }
  return summary.sort(byDeviceThenWindow);
}

function byDeviceThenWindow(a: WindowSummary, b: WindowSummary): number {
  if (a.deviceId !== b.deviceId) return a.deviceId < b.deviceId ? -1 : 1;
  return a.windowStart - b.windowStart;
}
