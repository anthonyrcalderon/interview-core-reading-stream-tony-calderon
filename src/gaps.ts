import { createCleaner } from './cleaner.ts';
import type { Config, Gap, Reading } from './types.ts';

/**
 * Tier 2. Report every gap in each device's accepted readings.
 * See "Tier 2" in the README.
 */
export function detectGaps(readings: Reading[], config: Config): Gap[] {
  const cleaner = createCleaner(config);
  const acceptedTs = new Map<string, number[]>();

  for (const reading of readings) {
    if (!cleaner.accept(reading)) continue;
    const timestamps = acceptedTs.get(reading.deviceId);
    if (timestamps) timestamps.push(reading.ts);
    else acceptedTs.set(reading.deviceId, [reading.ts]);
  }

  const gaps: Gap[] = [];
  // The default sort is a plain string comparison, which is the order we want.
  for (const deviceId of [...acceptedTs.keys()].sort()) {
    const timestamps = acceptedTs.get(deviceId)!.sort((a, b) => a - b);
    for (let i = 1; i < timestamps.length; i++) {
      const start = timestamps[i - 1];
      const end = timestamps[i];
      if (end - start > config.gapMs) gaps.push({ deviceId, start, end });
    }
  }
  return gaps;
}
