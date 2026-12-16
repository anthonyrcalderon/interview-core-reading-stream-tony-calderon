import type { Config, Reading } from './types.ts';

/** Decides, one reading at a time in arrival order, whether each is accepted. */
export type Cleaner = {
  accept(reading: Reading): boolean;
};

type DeviceState = {
  /** Every `seq` that has arrived, accepted or not. */
  seqSeen: Set<number>;
  /** Newest accepted `ts`; `-Infinity` until a reading is accepted. */
  newestTs: number;
};

/** The drop rules from the README, in one place so that every consumer agrees on them. */
export function createCleaner(config: Config): Cleaner {
  const devices = new Map<string, DeviceState>();

  return {
    accept({ deviceId, ts, seq, value }) {
      let device = devices.get(deviceId);
      if (!device) {
        device = { seqSeen: new Set(), newestTs: -Infinity };
        devices.set(deviceId, device);
      }

      // Record the seq before any other check: a dropped reading still makes its resends duplicates.
      if (device.seqSeen.has(seq)) return false;
      device.seqSeen.add(seq);

      if (!isValid(value, config)) return false;
      if (ts < device.newestTs - config.maxLatenessMs) return false;

      device.newestTs = Math.max(device.newestTs, ts);
      return true;
    },
  };
}

function isValid(value: number | null, { validRange }: Config): value is number {
  return Number.isFinite(value) && value! >= validRange.min && value! <= validRange.max;
}
