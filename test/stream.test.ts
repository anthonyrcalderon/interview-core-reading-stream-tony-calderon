import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../scripts/generate.ts';
import { createStream, summarize, type Config, type Reading, type WindowSummary } from '../src/index.ts';
import { createMeasuredStream } from '../src/stream.ts';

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

/** Streams everything and returns all the windows, in the order `summarize` uses. */
function streamAll(readings: Reading[], cfg: Config): WindowSummary[] {
  const stream = createStream(cfg);
  const out = readings.flatMap((reading) => stream.push(reading));
  out.push(...stream.end());
  return out.sort((a, b) =>
    a.deviceId === b.deviceId ? a.windowStart - b.windowStart : a.deviceId < b.deviceId ? -1 : 1,
  );
}

test('a window closes exactly when no acceptable reading could still land in it', () => {
  const stream = createStream(config);
  stream.push(r('a', 59_000, 1));
  // Cutoff 59 999: a reading there would still be accepted, so the window stays open.
  assert.deepEqual(stream.push(r('a', 64_999, 2)), []);
  assert.deepEqual(stream.push(r('a', 59_999, 3)), []);
  // Cutoff 60 000: the first window is final.
  assert.deepEqual(stream.push(r('a', 65_000, 4)), [
    { deviceId: 'a', windowStart: 0, count: 2, min: 1, max: 3, avg: 2 },
  ]);
  assert.deepEqual(stream.end(), [{ deviceId: 'a', windowStart: 60_000, count: 2, min: 2, max: 4, avg: 3 }]);
});

test('one reading can close several windows', () => {
  const stream = createStream({ ...config, maxLatenessMs: 120_000 });
  stream.push(r('a', 1_000));
  stream.push(r('a', 61_000));
  const closed = stream.push(r('a', 1_000_000));
  assert.deepEqual(closed.map((w) => w.windowStart).sort((a, b) => a - b), [0, 60_000]);
});

test('other devices and dropped readings do not close a window', () => {
  const stream = createStream(config);
  stream.push(r('a', 1_000));
  assert.deepEqual(stream.push(r('b', 500_000)), []);
  assert.deepEqual(stream.push(r('a', 500_000, null)), []);
  assert.deepEqual(stream.end().map((w) => w.deviceId).sort(), ['a', 'b']);
});

test('end returns nothing for an empty stream, and push after end throws', () => {
  const stream = createStream(config);
  assert.deepEqual(stream.end(), []);
  assert.throws(() => stream.push(r('a', 1_000)), /after end/);
});

test('matches summarize on generated data, for a range of configs', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const readings = generate({ seed, devices: 3, minutes: 5 });
    for (const windowMs of [700, 10_000, 60_000]) {
      for (const maxLatenessMs of [0, 1_000, 5_000, 90_000]) {
        const cfg = { ...config, windowMs, maxLatenessMs };
        // Both add up values in arrival order, so even the averages are identical.
        assert.deepEqual(streamAll(readings, cfg), summarize(readings, cfg), JSON.stringify({ seed, ...cfg }));
      }
    }
  }
});

test('matches summarize when many seqs are missing, invalid or resent with another value', () => {
  // Keep a third of the seqs, make every other one null, and resend each as valid a little later.
  for (let seed = 1; seed <= 20; seed++) {
    const kept = generate({ seed, devices: 2, minutes: 10 }).filter(({ seq }) => (seq * 7) % 3 === 0);
    const readings: Reading[] = [];
    kept.forEach((reading, i) => {
      readings.push(i % 2 ? { ...reading, value: null } : reading);
      if (i >= 4) readings.push({ ...kept[i - 4], value: 99 });
    });
    for (const maxLatenessMs of [0, 5_000, 60_000]) {
      const cfg = { ...config, windowMs: 10_000, maxLatenessMs };
      assert.deepEqual(streamAll(readings, cfg), summarize(readings, cfg), JSON.stringify({ seed, maxLatenessMs }));
    }
  }
});

/** Pushes `count` readings, one a second, and returns the most that was ever held. */
function peakHeld(count: number, reading: (i: number) => Reading | undefined) {
  const stream = createMeasuredStream(config);
  const peak = { openWindows: 0, seqRanges: 0 };
  for (let i = 0; i < count; i++) {
    const next = reading(i);
    if (!next) continue;
    stream.push(next);
    const held = stream.held();
    peak.openWindows = Math.max(peak.openWindows, held.openWindows);
    peak.seqRanges = Math.max(peak.seqRanges, held.seqRanges);
  }
  return peak;
}

test('memory stays bounded on a long stream that keeps losing readings', () => {
  // Every third seq never arrives, so ranges cannot merge and have to be forgotten.
  const peak = peakHeld(200_000, (i) => (i % 3 === 0 ? undefined : r('a', i * 1_000, 1, i)));
  assert.ok(peak.openWindows <= 2, `${peak.openWindows} open windows`);
  assert.ok(peak.seqRanges <= 16, `${peak.seqRanges} seq ranges`);
});

test('memory stays bounded when a device only ever sends invalid values', () => {
  // Nothing is accepted, so the cutoff never moves and no seq can be forgotten.
  const peak = peakHeld(200_000, (i) => r('a', i * 1_000, null, i));
  assert.deepEqual(peak, { openWindows: 0, seqRanges: 1 });
});

test('a resend of an invalid reading is still dropped after a long run of them', () => {
  const stream = createStream(config);
  for (let i = 0; i < 10_000; i++) stream.push(r('a', i * 1_000, null, i));
  stream.push(r('a', 0, 50, 0));
  stream.push(r('a', 5_000_000, 50, 5_000));
  assert.deepEqual(stream.end(), []);
});
