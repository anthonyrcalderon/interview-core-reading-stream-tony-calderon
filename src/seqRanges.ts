type Range = {
  /** First and last `seq` in the range, both inclusive. */
  from: number;
  to: number;
  /** Newest `ts` of any reading in the range. */
  maxTs: number;
};

/** Below this many ranges, forgetting isn't worth a pass over the list. */
const MIN_SWEEP = 16;

/**
 * The set of `seq`s seen from one device, stored as runs of consecutive numbers.
 * A run costs the same however long it is, so only missing `seq`s add to the size.
 */
export class SeqRanges {
  /** Sorted by `from`; never overlapping or adjacent. */
  #ranges: Range[] = [];
  #sweepAt = MIN_SWEEP;

  get size(): number {
    return this.#ranges.length;
  }

  /** Adds `seq`, seen at `ts`. Returns false if it was already there. */
  add(seq: number, ts: number): boolean {
    const ranges = this.#ranges;

    // Binary search for the first range that starts after `seq`.
    let lo = 0;
    let hi = ranges.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (ranges[mid].from > seq) hi = mid;
      else lo = mid + 1;
    }
    const before = ranges[lo - 1];
    const after = ranges[lo];
    if (before && seq <= before.to) return false;

    const joinsBefore = before !== undefined && before.to + 1 === seq;
    const joinsAfter = after !== undefined && seq + 1 === after.from;
    if (joinsBefore && joinsAfter) {
      before.to = after.to;
      before.maxTs = Math.max(before.maxTs, after.maxTs, ts);
      ranges.splice(lo, 1);
    } else if (joinsBefore) {
      before.to = seq;
      before.maxTs = Math.max(before.maxTs, ts);
    } else if (joinsAfter) {
      after.from = seq;
      after.maxTs = Math.max(after.maxTs, ts);
    } else {
      ranges.splice(lo, 0, { from: seq, to: seq, maxTs: ts });
    }
    return true;
  }

  /**
   * Allows ranges that lie entirely before `cutoffTs` to be forgotten. They go once the
   * list has doubled since the last pass, so the cost per call is constant on average.
   */
  forgetBefore(cutoffTs: number): void {
    if (this.#ranges.length < this.#sweepAt) return;
    this.#ranges = this.#ranges.filter((range) => range.maxTs >= cutoffTs);
    this.#sweepAt = Math.max(MIN_SWEEP, this.#ranges.length * 2);
  }
}
