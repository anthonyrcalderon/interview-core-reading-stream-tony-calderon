# Notes

## What I did

Implemented Tier 1 and both halves of Tier 2.

- Created a shared `Cleaner` for the drop rules, used independently by `summarize()`, `detectGaps()` and `createStream()`.
- `summarize()` and `detectGaps()` follow the README's rules for a given array of readings.
- `createStream()` shares its window logic with `summarize()`, and keeps memory bounded:
  - Seen `seq`s are stored as ranges instead of a `Set`, and old ranges are cleared periodically.
  - **Known limit:** ranges can still build up for a device that sends only invalid values and keeps losing `seq`s.
- Added tests for all three. For `createStream()`:
  - Results are compared with `summarize()` on generated data.
  - A test-only `createMeasuredStream()` so tests can check the memory bound.

## Assumptions

I made the following assumptions based on the README and the example data. With more time, I'd add explicit validation to enforce these.

- A resent reading always has the same `ts` as the original, and devices don't reuse `seq`s.
- Timestamps can be trusted, so a valid reading is never from far in the future.
- The number of devices is limited, since each one takes up a little memory.

## With more time

The majority of my time was spent reading and understanding the requests and given code base, along with reviewing the solutions given by AI. I'm sure I could have had AI create the work for Tier 3, but since I wouldn't have time to review it, I left it out.

Given more time, I'd work on the following:

- **(Tier 3)** An approximate p95, using a fixed-size histogram over `validRange`. An exact one needs every value in each open window, which weakens the memory bound.
- A limit on the `seq` ranges kept for a broken device, trading some accuracy for a firm memory bound.
- Counts of dropped readings by reason, since a broken sensor currently just looks quiet.
- Expiring devices that have been silent for a long time.

## Use of AI

I used Claude Code. It wrote most of the code and tests and the first draft of these notes; I directed the work, reviewed it and made small edits. There were no agent files. The transcript is in `transcripts/`.
