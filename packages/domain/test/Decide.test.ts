import { expect, it } from "@effect/vitest";
import * as Cause from "effect/Cause";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as TestClock from "effect/testing/TestClock";
import { Cleared, Clear, Counter, Operator } from "./fixtures/Counter.aggregate.ts";
import { Dispatch, Hold } from "./fixtures/Dispatch.aggregate.ts";
import { idOf } from "./fixtures/hash.ts";
import { Lapsed, Lease, Renew, Renewed } from "./fixtures/Lease.aggregate.ts";
import { Start, Ticket } from "./fixtures/Ticket.aggregate.ts";

// An aggregate decides a command on a state the caller stores, without a
// platform: an SQL row, for example.

const day = (days: number) => DateTime.makeUnsafe(days * 24 * 60 * 60 * 1000);

it.effect("an accepted command gives its events and the state they leave", () =>
  Effect.gen(function* () {
    const decided = yield* Lease.decide({ until: day(10) }, new Renew({ id: "l-1" }));
    expect(decided).toEqual({
      events: [new Renewed({ until: day(40) })],
      state: { until: day(40) },
    });
  }),
);

it.effect("a refused command fails with its rejection, at the time of the clock", () =>
  Effect.gen(function* () {
    yield* TestClock.setTime(DateTime.toEpochMillis(day(11)));
    const rejection: Lapsed = yield* Effect.flip(
      Lease.decide({ until: day(10) }, new Renew({ id: "l-1" })),
    );
    expect(rejection).toEqual(new Lapsed());
  }),
);

it.effect("a handler reads the context its command's middleware would provide", () =>
  Effect.gen(function* () {
    const decided = yield* Counter.decide({ count: 2 }, new Clear({ id: "c-1" }));
    expect(decided).toEqual({
      events: [new Cleared({ by: { admin: true } })],
      state: { count: 0 },
    });
  }).pipe(Effect.provideService(Operator, { admin: true })),
);

it.effect("the events continue from the version the caller stored with the state", () =>
  Effect.gen(function* () {
    const start = new Start({ target: "t-1" });
    const first = yield* Ticket.decide(Ticket.definition.initial, start);
    const second = yield* Ticket.decide(first.state, start, { version: first.events.length });
    expect(second.state).toEqual({ open: true, runs: 2, lastRun: idOf(2) });
  }),
);

it.effect("a handler that only a server could finish is a defect", () =>
  Effect.gen(function* () {
    const exit = yield* Effect.exit(Dispatch.decide({ by: "" }, new Hold({ id: "d-1" })));
    expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true);
  }),
);
