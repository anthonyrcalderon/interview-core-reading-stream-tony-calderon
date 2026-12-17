import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectGaps, type Config, type Reading } from '../src/index.ts';

const config: Config = {
  windowMs: 60_000,
  maxLatenessMs: 5_000,
  gapMs: 10_000,
  validRange: { min: -40, max: 125 },
};

let nextSeq = 1_000;
const r = (deviceId: string, ts: number, value: number | null = 1, seq = nextSeq++): Reading => ({
  deviceId,
  ts,
  seq,
  value,
});

test('no readings, or a single reading, gives no gaps', () => {
  assert.deepEqual(detectGaps([], config), []);
  assert.deepEqual(detectGaps([r('a', 1_000)], config), []);
});

test('exactly gapMs apart is not a gap; one ms more is', () => {
  assert.deepEqual(detectGaps([r('a', 0), r('a', 10_000)], config), []);
  assert.deepEqual(detectGaps([r('a', 0), r('a', 10_001)], config), [{ deviceId: 'a', start: 0, end: 10_001 }]);
});

test('readings are compared in ts order, not arrival order', () => {
  // 8 s arrives last but splits the 0-12 s silence into two short ones.
  assert.deepEqual(detectGaps([r('a', 0), r('a', 12_000), r('a', 8_000)], config), []);
});

test('dropped readings do not break up a gap', () => {
  const gap = [{ deviceId: 'a', start: 0, end: 20_000 }];
  assert.deepEqual(detectGaps([r('a', 0), r('a', 10_000, null), r('a', 20_000)], config), gap, 'invalid');
  assert.deepEqual(detectGaps([r('a', 0), r('a', 20_000), r('a', 10_000)], config), gap, 'too late');
  assert.deepEqual(
    detectGaps([r('a', 0), r('a', 10_000, null, 7), r('a', 10_000, 1, 7), r('a', 20_000)], config),
    gap,
    'duplicate',
  );
});

test('gaps are per device, and sorted by deviceId, then start', () => {
  // 'B' < 'a' in plain string comparison, but not with localeCompare.
  const readings = [r('a', 0), r('B', 5_000), r('a', 20_000), r('B', 30_000), r('a', 40_000)];
  assert.deepEqual(detectGaps(readings, config), [
    { deviceId: 'B', start: 5_000, end: 30_000 },
    { deviceId: 'a', start: 0, end: 20_000 },
    { deviceId: 'a', start: 20_000, end: 40_000 },
  ]);
});
