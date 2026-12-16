import { createCleaner } from './cleaner.ts';
import type { Config, Reading, WindowSummary } from './types.ts';
import { addToWindow, toSummary, type DeviceWindows } from './windows.ts';

export type Stream = {
  /** Accept one reading, in arrival order. Returns any windows that just became final. */
  push(reading: Reading): WindowSummary[];
  /** The input is over. Returns every window still open. */
  end(): WindowSummary[];
};

/** A stream that also reports how much it is holding, so tests can check the memory bound. */
export type MeasuredStream = Stream & {
  held(): { openWindows: number; seqRanges: number };
};

/**
 * Tier 2. A streaming version of `summarize` that holds bounded memory.
 * See "Tier 2" in the README.
 */
export function createStream(config: Config): Stream {
  return createMeasuredStream(config);
}

/** For tests; everything else should use `createStream`. */
export function createMeasuredStream(config: Config): MeasuredStream {
  const cleaner = createCleaner(config, { forgetOldSeqs: true });
  const devices = new Map<string, DeviceWindows>();
  let ended = false;

  return {
    push(reading) {
      if (ended) throw new Error('push called after end');
      // Only an accepted reading can move the cutoff, so only then can a window close.
      if (!cleaner.accept(reading)) return [];

      const { deviceId } = reading;
      let windows = devices.get(deviceId);
      if (!windows) devices.set(deviceId, (windows = new Map()));
      addToWindow(windows, reading, config);

      // A window's end is exclusive, so at `end === cutoff` every reading it could get is too late.
      const cutoff = cleaner.cutoffTs(deviceId);
      const closed: WindowSummary[] = [];
      for (const [windowStart, totals] of windows) {
        if (windowStart + config.windowMs > cutoff) continue;
        closed.push(toSummary(deviceId, windowStart, totals));
        windows.delete(windowStart);
      }
      return closed;
    },

    end() {
      ended = true;
      const rest: WindowSummary[] = [];
      for (const [deviceId, windows] of devices) {
        for (const [windowStart, totals] of windows) rest.push(toSummary(deviceId, windowStart, totals));
      }
      devices.clear();
      return rest;
    },

    held() {
      let openWindows = 0;
      for (const windows of devices.values()) openWindows += windows.size;
      return { openWindows, seqRanges: cleaner.seqRangeCount() };
    },
  };
}
