import { SeqRanges } from './seqRanges.ts';
import type { Config, Reading } from './types.ts';

/** Decides, one reading at a time in arrival order, whether each is accepted. */
export type Cleaner = {
  accept(reading: Reading): boolean;
  /** Any later reading from this device with a `ts` before this will be dropped as too late. */
  cutoffTs(deviceId: string): number;
  /** How many `seq` ranges are held, across all devices. For showing that memory is bounded. */
  seqRangeCount(): number;
};

export type CleanerOptions = {
  /**
   * Forget `seq`s once their `ts` is behind the cutoff. A resend has the same `ts` as the
   * original, so it would be dropped as too late anyway.
   */
  forgetOldSeqs?: boolean;
};

type DeviceState = {
  /** Every `seq` that has arrived, accepted or not. */
  seqSeen: SeqRanges;
  /** Newest accepted `ts`; `-Infinity` until a reading is accepted. */
  newestTs: number;
};

/** The drop rules from the README, in one place so that every consumer agrees on them. */
export function createCleaner(config: Config, { forgetOldSeqs = false }: CleanerOptions = {}): Cleaner {
  const devices = new Map<string, DeviceState>();

  return {
    accept({ deviceId, ts, seq, value }) {
      let device = devices.get(deviceId);
      if (!device) {
        device = { seqSeen: new SeqRanges(), newestTs: -Infinity };
        devices.set(deviceId, device);
      }

      // Record the seq before any other check: a dropped reading still makes its resends duplicates.
      if (!device.seqSeen.add(seq, ts)) return false;
      if (forgetOldSeqs) device.seqSeen.forgetBefore(device.newestTs - config.maxLatenessMs);

      if (!isValid(value, config)) return false;
      if (ts < device.newestTs - config.maxLatenessMs) return false;

      device.newestTs = Math.max(device.newestTs, ts);
      return true;
    },

    cutoffTs(deviceId) {
      return (devices.get(deviceId)?.newestTs ?? -Infinity) - config.maxLatenessMs;
    },

    seqRangeCount() {
      let count = 0;
      for (const { seqSeen } of devices.values()) count += seqSeen.size;
      return count;
    },
  };
}

function isValid(value: number | null, { validRange }: Config): value is number {
  return Number.isFinite(value) && value! >= validRange.min && value! <= validRange.max;
}
