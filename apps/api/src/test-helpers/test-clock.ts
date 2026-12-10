import { Layer } from "effect";
import { TestClock } from "effect/testing";

/** A `Clock` that stands at `now` (ms) and stays there: the time an Effect
 * test reads. A path that sleeps, times out or retries never wakes unless the
 * test adjusts the clock. */
export const clockAt = (now: number) =>
  Layer.effectDiscard(TestClock.setTime(now)).pipe(
    Layer.provideMerge(TestClock.layer()),
  );
