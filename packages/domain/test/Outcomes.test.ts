import * as Domain from "@alchemy.run/domain";
import type * as Aggregate from "@alchemy.run/domain/Aggregate";
import * as Native from "@alchemy.run/domain/Native";
import * as Verify from "@alchemy.run/domain/Verify";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import {
  BoundaryRefused,
  MAX_SKEW_MS,
  QuoteOutcome,
  type RecordQuote,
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

it.effect("the native backend cannot silently skip outcome rules", () =>
  Effect.gen(function* () {
    const failure = yield* Effect.flip(
      Native.check(Feed, {
        source: new URL(import.meta.url),
        apis: [FeedApi],
        binary: "/no-binary-required",
      }),
    );
    expect(failure.reason).toContain("BoundaryRefused");
    expect(failure.reason).toContain("Verify.aggregate");
  }),
);
