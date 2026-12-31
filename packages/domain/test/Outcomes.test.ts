import * as Domain from "@alchemy.run/domain";
import type * as Aggregate from "@alchemy.run/domain/Aggregate";
import * as Verify from "@alchemy.run/domain/Verify";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import {
  BoundaryRefused,
  FutureQuote,
  InvalidPrice,
  MAX_SKEW_MS,
  QuoteOutcome,
  RecordQuote,
  StaleRefused,
  TieDropped,
} from "./fixtures/QuoteOutcome.aggregate.ts";

const options = { require: { proved: "all" } } as const;

const standings = (report: Verify.AggregateReport) =>
  Object.fromEntries(report.rules.map((rule) => [rule.name, rule.standing]));

/** Fails to verify `target`, and gives the standings and the real run that breaks `rule`. */
const breaking = Effect.fn(function* (target: Aggregate.Any, rule: string) {
  const failed = yield* Verify.aggregate(target, options).pipe(Effect.flip);
  assert(failed._tag === "NotVerified", failed.message);
  const story = failed.report.explored.invariants.find((one) => one.name === rule)?.broken;
  assert(story !== undefined, `${rule} has no counterexample`);
  const proof = failed.report.proof.outcomes.find((one) => one.name === rule);
  expect(proof?.commands[0]?.verdict).toMatchObject({ _tag: "Violated" });
  return {
    standings: standings(failed.report),
    commands: story.map((move) => move.command as RecordQuote),
    last: story.at(-1)?.outcome,
  };
});

it.effect(
  "outcomes are proved of every handled command, and transitions only of recorded steps",
  () =>
    Effect.gen(function* () {
      const report = yield* Verify.aggregate(QuoteOutcome, options);
      expect(standings(report)).toEqual({
        AStepRecords: "proved",
        RecordsExactlyCurrentQuotes: "proved",
        RefusesExactlyUnacceptableQuotes: "proved",
        NoEventKeepsTheState: "proved",
        ARefusalSaysWhy: "proved",
      });
    }).pipe(Effect.provide(NodeServices.layer)),
  60_000,
);

it.effect(
  "a no-op that owes an event breaks an outcome",
  () =>
    Effect.gen(function* () {
      const broken = yield* breaking(TieDropped, "RecordsExactlyCurrentQuotes");
      expect(broken.standings).toEqual({
        RecordsExactlyCurrentQuotes: "broken",
        RefusesExactlyUnacceptableQuotes: "proved",
      });
      expect(broken.commands).toHaveLength(2);
      expect(broken.commands[1]?.observedAtMs).toBe(broken.commands[0]?.observedAtMs);
      expect(broken.last).toMatchObject({ _tag: "Accepted", events: [] });
    }).pipe(Effect.provide(NodeServices.layer)),
  60_000,
);

it.effect(
  "a refusal that owes an event breaks an outcome, exactly at the allowed skew",
  () =>
    Effect.gen(function* () {
      const broken = yield* breaking(BoundaryRefused, "RecordsExactlyCurrentQuotes");
      expect(broken.standings).toEqual({
        RecordsExactlyCurrentQuotes: "broken",
        RefusesExactlyUnacceptableQuotes: "broken",
      });
      expect(broken.commands).toHaveLength(1);
      const [command] = broken.commands;
      assert(command !== undefined);
      expect(command.observedAtMs - command.nowMs).toBe(MAX_SKEW_MS);
      expect(broken.last).toMatchObject({
        _tag: "Rejected",
        rejection: { _tag: "FutureQuote" },
      });
    }).pipe(Effect.provide(NodeServices.layer)),
  60_000,
);

it.effect(
  "a refusal in place of a no-op breaks an outcome, though neither records an event",
  () =>
    Effect.gen(function* () {
      const broken = yield* breaking(StaleRefused, "RefusesExactlyUnacceptableQuotes");
      expect(broken.standings).toEqual({
        RecordsExactlyCurrentQuotes: "proved",
        RefusesExactlyUnacceptableQuotes: "broken",
      });
      const [first, second] = broken.commands;
      assert(first !== undefined && second !== undefined);
      expect(broken.commands).toHaveLength(2);
      expect(second.observedAtMs).toBeLessThan(first.observedAtMs);
      expect(broken.last).toMatchObject({ _tag: "Rejected" });
    }).pipe(Effect.provide(NodeServices.layer)),
  60_000,
);

class Feed extends Domain.Model("Feed", {
  aggregates: [BoundaryRefused],
}) {}

class FeedApi extends Domain.Api("FeedApi", {
  model: Feed,
  commands: ["RecordQuote"],
  views: [],
  streams: [],
  queries: [],
}) {}

it.effect("model replay checks an outcome when the first command is rejected", () =>
  Effect.gen(function* () {
    const report = yield* Verify.replayed(Feed, { apis: [FeedApi], depth: 1 });
    const rule = report.rules.find(
      (one) => one.name === "BoundaryRefused.RecordsExactlyCurrentQuotes",
    );
    expect(rule).toMatchObject({ kind: "outcome", standing: "broken" });
    expect(rule?.story?.at(-1)?.outcome).toMatchObject({ _tag: "Rejected" });
  }).pipe(Effect.provide(NodeServices.layer)),
);

class Quotes extends Domain.Model("Quotes", { aggregates: [QuoteOutcome] }) {}
class Ties extends Domain.Model("Ties", { aggregates: [TieDropped] }) {}
class Stale extends Domain.Model("Stale", { aggregates: [StaleRefused] }) {}

class QuotesApi extends Domain.Api("QuotesApi", {
  model: Quotes,
  commands: ["RecordQuote"],
  views: [],
  streams: [],
  queries: [],
}) {}
class TiesApi extends Domain.Api("TiesApi", {
  model: Ties,
  commands: ["RecordQuote"],
  views: [],
  streams: [],
  queries: [],
}) {}
class StaleApi extends Domain.Api("StaleApi", {
  model: Stale,
  commands: ["RecordQuote"],
  views: [],
  streams: [],
  queries: [],
}) {}

const native = {
  source: new URL(import.meta.url),
  depth: 2,
  values: {
    id: ["knife"],
    nowMs: [0],
    observedAtMs: [0, 1, MAX_SKEW_MS, MAX_SKEW_MS + 1],
    priceUsdCents: [-1, 0],
  },
};

it.effect(
  "native induction proves outcomes on writes, no-ops and refusals",
  () =>
    Effect.gen(function* () {
      const report = yield* Verify.model(Quotes, { ...native, apis: [QuotesApi], ...options });
      expect(report.rules.map(({ name, kind, standing }) => [name, kind, standing])).toEqual([
        ["QuoteOutcome.AStepRecords", "transition", "proved"],
        ["QuoteOutcome.RecordsExactlyCurrentQuotes", "outcome", "proved"],
        ["QuoteOutcome.RefusesExactlyUnacceptableQuotes", "outcome", "proved"],
        ["QuoteOutcome.NoEventKeepsTheState", "outcome", "proved"],
        ["QuoteOutcome.ARefusalSaysWhy", "outcome", "proved"],
      ]);
      expect(report.handlers.differs).toEqual([]);
      expect(report.handlers.left).toEqual([]);
      expect(report.handlers.same).toBeGreaterThan(5);
    }).pipe(Effect.provide(NodeServices.layer)),
  60_000,
);

const violations = [
  [Feed, FeedApi, "BoundaryRefused.RecordsExactlyCurrentQuotes", 1, "rejects FutureQuote"],
  [Ties, TiesApi, "TieDropped.RecordsExactlyCurrentQuotes", 2, "records nothing"],
  [Stale, StaleApi, "StaleRefused.RefusesExactlyUnacceptableQuotes", 2, "rejects FutureQuote"],
] as const;

it.effect(
  "native search keeps the first refusal, a dropped tie and a stale refusal in its traces",
  () =>
    Effect.gen(function* () {
      for (const [model, api, name, steps, way] of violations) {
        const report = yield* Verify.report(model, { ...native, apis: [api] });
        const rule = report.rules.find((one) => one.name === name);
        expect(rule).toMatchObject({ kind: "outcome", standing: "broken", why: { way } });
        expect(rule?.trace).toHaveLength(steps);
        expect(rule?.why?.fixes[0]).toMatchObject({ fix: "decide", command: "RecordQuote" });
        expect(report.undone).toEqual([]);
        expect(report.handlers.differs).toEqual([]);
        expect(report.handlers.left).toEqual([]);
        if (way === "rejects FutureQuote")
          expect(rule?.why?.rejection).toMatchObject({
            _tag: "FutureQuote",
            maxAllowedMs: MAX_SKEW_MS,
          });
      }
    }).pipe(Effect.provide(NodeServices.layer)),
  60_000,
);

it.effect(
  "a bounded search cannot prove an outcome by missing the faulty path",
  () =>
    Effect.gen(function* () {
      for (const [model, api, name, , way] of violations) {
        // Only a valid first quote is searched. A proof must still consider later
        // quotes and every timestamp, including exactly the clock skew limit.
        const report = yield* Verify.report(model, {
          ...native,
          depth: 1,
          apis: [api],
          scope: {
            ids: ["knife"],
            numbers: [0],
            fields: { ...native.values, observedAtMs: [0], priceUsdCents: [1] },
          },
        });
        expect(report.rules.find((one) => one.name === name)).toMatchObject({
          kind: "outcome",
          standing: "checked",
          why: { reason: "not-inductive", way },
        });
      }
    }).pipe(Effect.provide(NodeServices.layer)),
  60_000,
);

class Yielded extends Domain.Aggregate("Yielded", {
  id: Schema.String,
  state: Schema.Struct({ count: Schema.Int }),
  initial: { count: 0 },
  commands: [RecordQuote],
  keyOf: (command) => command.id,
  decide: {
    RecordQuote: Effect.fn(function* (_, command) {
      if (command.observedAtMs > command.nowMs)
        return yield* new FutureQuote({ maxAllowedMs: command.nowMs });
      return [];
    }),
  },
  evolve: { QuoteRecorded: (state) => state },
  outcomes: {
    CarriesTheLimit: ({ command, rejection }) =>
      command.observedAtMs <= command.nowMs
        ? rejection === undefined
        : rejection !== undefined &&
          rejection._tag === "FutureQuote" &&
          rejection.maxAllowedMs === command.nowMs,
  },
}) {}
class Yielding extends Domain.Model("Yielding", { aggregates: [Yielded] }) {}
class YieldingApi extends Domain.Api("YieldingApi", {
  model: Yielding,
  commands: ["RecordQuote"],
  views: [],
  streams: [],
  queries: [],
}) {}

it.effect(
  "native induction and sampling retain the fields of a yielded rejection",
  () =>
    Effect.gen(function* () {
      const report = yield* Verify.model(Yielding, { ...native, apis: [YieldingApi], ...options });
      expect(report.rules[0]).toMatchObject({
        name: "Yielded.CarriesTheLimit",
        kind: "outcome",
        standing: "proved",
      });
      expect(report.handlers.left).toEqual([]);
      expect(report.handlers.differs).toEqual([]);
    }).pipe(Effect.provide(NodeServices.layer)),
  60_000,
);

it.effect(
  "a walk can end on a refusal that breaks a rule without changing the state",
  () =>
    Effect.gen(function* () {
      const report = yield* Verify.report(Feed, {
        source: native.source,
        apis: [FeedApi],
        engine: "walk",
        proofs: false,
        walks: { count: 1, seed: 1 },
        depth: 1,
        scope: { ids: ["knife"], numbers: [0], fields: { observedAtMs: [MAX_SKEW_MS] } },
      });
      const rule = report.rules.find(
        (one) => one.name === "BoundaryRefused.RecordsExactlyCurrentQuotes",
      );
      expect(rule).toMatchObject({
        kind: "outcome",
        standing: "broken",
        why: { way: "rejects FutureQuote" },
      });
      expect(rule?.trace).toHaveLength(1);
    }).pipe(Effect.provide(NodeServices.layer)),
  60_000,
);

it.effect(
  "a report that omits an outcome from the loaded model cannot pass",
  () =>
    Effect.gen(function* () {
      // The program gained a rule since the source the engine is given was written.
      class Revised extends QuoteOutcome {
        static override readonly definition = {
          ...QuoteOutcome.definition,
          outcomes: { ...QuoteOutcome.definition.outcomes, NewObligation: () => false },
        };
      }
      class RevisedQuotes extends Domain.Model("Quotes", { aggregates: [Revised] }) {}
      const error = yield* Verify.report(RevisedQuotes, {
        apis: [QuotesApi],
        source: native.source,
        proofs: false,
        depth: 1,
      }).pipe(Effect.flip);
      expect(error.message).toContain("Missing outcome QuoteOutcome.NewObligation");
    }).pipe(Effect.provide(NodeServices.layer)),
  60_000,
);

/** Choosing the wrong branch of catchTag turns an accepted no-op into a refusal. */
class Recovered extends Domain.Aggregate("Recovered", {
  id: Schema.String,
  state: Schema.Struct({ count: Schema.Int }),
  initial: { count: 0 },
  commands: [RecordQuote],
  keyOf: (command) => command.id,
  decide: {
    RecordQuote: Effect.fn(function* (_, command) {
      const problem: FutureQuote | InvalidPrice =
        command.priceUsdCents < 0
          ? new InvalidPrice()
          : new FutureQuote({ maxAllowedMs: MAX_SKEW_MS });
      const limit = yield* Effect.fail(problem).pipe(
        Effect.catchTag(
          "InvalidPrice",
          () => Effect.succeed(0),
          (other) => Effect.succeed(other.maxAllowedMs),
        ),
      );
      if (command.observedAtMs > limit) return yield* new FutureQuote({ maxAllowedMs: limit });
      return [];
    }),
  },
  evolve: { QuoteRecorded: (state) => state },
  outcomes: {
    UsesTheChosenLimit: ({ command, rejection }) => {
      const limit = command.priceUsdCents < 0 ? 0 : MAX_SKEW_MS;
      return command.observedAtMs <= limit
        ? rejection === undefined
        : rejection !== undefined &&
            rejection._tag === "FutureQuote" &&
            rejection.maxAllowedMs === limit;
    },
  },
}) {}
class Recoveries extends Domain.Model("Recoveries", { aggregates: [Recovered] }) {}
class RecoveriesApi extends Domain.Api("RecoveriesApi", {
  model: Recoveries,
  commands: ["RecordQuote"],
  views: [],
  streams: [],
  queries: [],
}) {}

it.effect(
  "induction uses both handlers of catchTag and the fields of the actual failure",
  () =>
    Effect.gen(function* () {
      const report = yield* Verify.model(Recoveries, {
        ...native,
        apis: [RecoveriesApi],
        ...options,
      });
      expect(report.rules[0]).toMatchObject({
        name: "Recovered.UsesTheChosenLimit",
        standing: "proved",
      });
      expect(report.handlers.left).toEqual([]);
      expect(report.handlers.differs).toEqual([]);
    }).pipe(Effect.provide(NodeServices.layer)),
  60_000,
);
