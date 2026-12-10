import { describe, it, expect, vi } from "vitest";
import { GateLogic } from "../gate-logic";

/**
 * Deterministic fake scheduler: `sleep(ms)` advances a mutable clock and
 * resolves on a microtask. Lets us assert the gate's pacing without real
 * timers. The gate is handed no time here: pacing never reads it.
 *
 * The yield before advancing matters: time must pass when a sleep COMPLETES,
 * not when it starts. Advancing at call time would bill each grant for the
 * cooldown chained behind it, hiding the difference between "granted now" and
 * "granted one cooldown from now".
 */
const fakeScheduler = () => {
  const state = { clock: 0 };
  return {
    sleep: async (ms: number) => {
      await Promise.resolve();
      state.clock += ms;
    },
    get clock() {
      return state.clock;
    },
  };
};

/** A clock the test moves by hand — `now()` is what the test hands the gate. */
const fakeClock = (start = 0) => {
  const state = { t: start };
  return {
    now: () => state.t,
    set: (t: number) => {
      state.t = t;
    },
    advance: (ms: number) => {
      state.t += ms;
    },
  };
};

const T0 = 0;

/** Clock reading at the moment each of `n` sequential grants completes. */
const grantTimes = async (
  gate: GateLogic,
  clock: () => number,
  n: number,
): Promise<number[]> => {
  // Sequential: each grant waits for the previous one before it asks.
  return Array.from({ length: n }).reduce<Promise<number[]>>(async (acc) => {
    const at = await acc;
    await gate.acquireToken(() => T0);
    return [...at, clock()];
  }, Promise.resolve([]));
};

/** 20 grants paced at 5/s: the full index fan-out, first at 0ms, last at 3800ms. */
const PACED_20 = Array.from({ length: 20 }, (_, i) => i * 200);

describe("GateLogic — call pacing", () => {
  it("throttles sustained demand to rate per second", async () => {
    const s = fakeScheduler();
    const gate = new GateLogic({
      ratePerSecond: 5,
      sleep: s.sleep,
    });

    // Grant times only. An idle gate owes the first caller nothing, and the
    // cooldown trailing the last grant is nobody's wait — billing either would
    // pass a gate that made every call queue behind a cooldown it never needed.
    // (No burst allowance: even spacing hits the same 5/s throughput.)
    expect(await grantTimes(gate, () => s.clock, 20)).toEqual(PACED_20);
  });

  it("keeps pacing when the clock never advances", async () => {
    // A DO advances `Date.now()` only on I/O; while every caller sleeps in
    // acquireToken there is none. A clock-driven bucket starves here — this
    // whole fan-out must still complete, and stay evenly paced, off relative
    // sleeps alone. Every grant is asked at the same `now`; the scheduler's
    // clock only tracks sleeps.
    const s = fakeScheduler();
    const gate = new GateLogic({ ratePerSecond: 5, sleep: s.sleep });

    expect(await grantTimes(gate, () => s.clock, 20)).toEqual(PACED_20);
  });
});

describe("GateLogic — single-flight", () => {
  it("elects exactly one leader among concurrent callers for a key", () => {
    const gate = new GateLogic();
    const results = Array.from({ length: 50 }, () =>
      gate.beginFlight("matches:next", T0),
    );
    expect(results.filter((t) => t !== null)).toHaveLength(1);
  });

  it("a different key gets its own leader", () => {
    const gate = new GateLogic();
    expect(gate.beginFlight("a", T0)).not.toBeNull();
    expect(gate.beginFlight("b", T0)).not.toBeNull();
    expect(gate.beginFlight("a", T0)).toBeNull();
  });

  it("endFlight releases the key so a later caller can lead again", () => {
    const gate = new GateLogic();
    const token = gate.beginFlight("k", T0)!;
    expect(gate.beginFlight("k", T0)).toBeNull();
    gate.endFlight("k", token);
    expect(gate.beginFlight("k", T0)).not.toBeNull();
  });

  it("an old leader's endFlight cannot release a newer leader's flight (#3467)", async () => {
    const clock = fakeClock();
    const gate = new GateLogic({ leaseMs: 1000 });
    const oldToken = gate.beginFlight("k", clock.now())!;

    clock.advance(1500); // old leader outruns its lease; a new leader reclaims
    const newToken = gate.beginFlight("k", clock.now())!;
    expect(newToken).not.toBe(oldToken);

    const released = vi.fn();
    const waiter = gate.awaitFlight("k").then(released);

    gate.endFlight("k", oldToken); // stale owner: must be a no-op
    await Promise.resolve();
    expect(released).not.toHaveBeenCalled();
    expect(gate.isInFlight("k", clock.now())).toBe(true);
    expect(gate.beginFlight("k", clock.now())).toBeNull(); // new leader still holds it

    gate.endFlight("k", newToken);
    await waiter;
    expect(released).toHaveBeenCalledTimes(1);
    expect(gate.isInFlight("k", clock.now())).toBe(false);
  });

  it("awaitFlight resolves when the leader ends its flight", async () => {
    const gate = new GateLogic();
    const token = gate.beginFlight("k", T0)!;

    const resolved = vi.fn();
    const waiter = gate.awaitFlight("k").then(resolved);

    await Promise.resolve();
    expect(resolved).not.toHaveBeenCalled(); // still in flight

    gate.endFlight("k", token);
    await waiter;
    expect(resolved).toHaveBeenCalledTimes(1);
  });

  it("awaitFlight for an idle key resolves immediately", async () => {
    const gate = new GateLogic();
    await expect(gate.awaitFlight("idle")).resolves.toBeUndefined();
  });

  it("awaitFlight gives up after the lease if the leader never ends", async () => {
    // Dead-leader guard: a leader killed before endFlight must not hang waiters.
    const gate = new GateLogic({ leaseMs: 20 });
    gate.beginFlight("k", T0); // leader never calls endFlight
    await expect(gate.awaitFlight("k")).resolves.toBeUndefined();
  });

  it("reclaims leadership after the lease expires (dead-leader guard)", () => {
    const clock = fakeClock();
    const gate = new GateLogic({ leaseMs: 1000 });

    expect(gate.beginFlight("k", clock.now())).not.toBeNull();
    expect(gate.beginFlight("k", clock.now())).toBeNull(); // live leader holds it
    expect(gate.isInFlight("k", clock.now())).toBe(true);

    clock.advance(1500); // leader died without endFlight; lease lapses

    expect(gate.isInFlight("k", clock.now())).toBe(false);
    expect(gate.beginFlight("k", clock.now())).not.toBeNull(); // reclaimed by the next caller
  });

  it("reclaiming a lapsed flight wakes anyone still awaiting it", async () => {
    const clock = fakeClock();
    const gate = new GateLogic({ leaseMs: 1000 });
    gate.beginFlight("k", clock.now());

    const woken = vi.fn();
    const waiter = gate.awaitFlight("k").then(woken);
    await Promise.resolve();
    expect(woken).not.toHaveBeenCalled();

    clock.advance(1500);
    gate.beginFlight("k", clock.now()); // reclaim → resolves the abandoned flight's promise
    await waiter;
    expect(woken).toHaveBeenCalledTimes(1);
  });

  it("N concurrent misses coalesce onto ONE fan-out", async () => {
    const gate = new GateLogic();
    const fanOut = vi.fn();

    // Each caller: if leader → run the (single) fan-out; else await + reuse.
    const caller = async () => {
      const token = gate.beginFlight("matches:next", T0);
      if (token !== null) {
        fanOut();
        await Promise.resolve(); // simulate async fan-out
        gate.endFlight("matches:next", token);
      } else {
        await gate.awaitFlight("matches:next");
      }
    };

    await Promise.all(Array.from({ length: 30 }, caller));
    expect(fanOut).toHaveBeenCalledTimes(1);
  });
});

describe("GateLogic — daily PSD call count (#3490)", () => {
  const DAY1 = Date.UTC(2026, 9, 15, 23, 59, 59);
  const DAY2 = Date.UTC(2026, 9, 16, 0, 0, 1);

  it("counts one call per acquireToken grant", async () => {
    const gate = new GateLogic({ ratePerSecond: 1e9 });
    await Promise.all(
      Array.from({ length: 12 }, () => gate.acquireToken(() => DAY1)),
    );
    expect(gate.getDailyCount(DAY1)).toBe(12);
  });

  it("reading the count takes no token and counts nothing", async () => {
    const s = fakeScheduler();
    const gate = new GateLogic({ ratePerSecond: 5, sleep: s.sleep });
    expect(gate.getDailyCount(DAY1)).toBe(0);
    expect(gate.getDailyCount(DAY1)).toBe(0);
    expect(s.clock).toBe(0);
    await gate.acquireToken(() => DAY1);
    expect(gate.getDailyCount(DAY1)).toBe(1);
  });

  it("rolls over at the UTC date boundary", async () => {
    const clock = fakeClock(DAY1);
    const gate = new GateLogic({ ratePerSecond: 1e9 });
    await gate.acquireToken(clock.now);
    await gate.acquireToken(clock.now);
    expect(gate.getDailyCount(clock.now())).toBe(2);
    clock.set(DAY2);
    expect(gate.getDailyCount(clock.now())).toBe(0);
    await gate.acquireToken(clock.now);
    expect(gate.getDailyCount(clock.now())).toBe(1);
  });

  it("counts a call on the day it is granted, not the day it was asked", async () => {
    // Queued behind another call before UTC midnight, granted after it.
    const s = fakeScheduler();
    const clock = fakeClock(DAY1);
    const gate = new GateLogic({ ratePerSecond: 5, sleep: s.sleep });
    await gate.acquireToken(clock.now);
    const queued = gate.acquireToken(clock.now);
    clock.set(DAY2);
    await queued;
    expect(gate.getDailyCount(DAY2)).toBe(1);
  });

  it("reports every change to onCount, and restoreCount resumes today's count", async () => {
    const seen: unknown[] = [];
    const gate = new GateLogic({
      ratePerSecond: 1e9,
      onCount: (c) => seen.push(c),
    });
    await gate.acquireToken(() => DAY1);
    expect(seen).toEqual([{ day: "2026-10-15", count: 1 }]);

    const restored = new GateLogic({ ratePerSecond: 1e9 });
    restored.restoreCount({ day: "2026-10-15", count: 40 }, DAY1);
    expect(restored.getDailyCount(DAY1)).toBe(40);
    await restored.acquireToken(() => DAY1);
    expect(restored.getDailyCount(DAY1)).toBe(41);
  });

  it("ignores a restored count from another day", () => {
    const gate = new GateLogic();
    gate.restoreCount({ day: "2026-10-14", count: 99 }, DAY1);
    expect(gate.getDailyCount(DAY1)).toBe(0);
  });
});
