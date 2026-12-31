import * as Temporal from "@alchemy.run/domain/Temporal";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import { Lever, Trip } from "./fixtures/Lever.model.ts";

const checker = process.env.TLA_CHECKER;
const live = it.effect.skipIf(!checker);
const run = <S, I>(options: Temporal.Options<S, I>) =>
  Temporal.check(options).pipe(Effect.provide(NodeServices.layer));

const toggle: Temporal.Options<number, string> = {
  initial: 0,
  actions: [{ inputs: ["flip"], fairness: "weak" }],
  next: (state) => 1 - state,
  property: Temporal.eventually((state) => state === 1),
};

it.effect("never reports success for a truncated graph", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(run({ ...toggle, maxStates: 1 }));
    expect(error.message).toMatch(/maxStates/);
  }),
);

it.effect("cannot turn a missing checker into a checked result", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(run({ ...toggle, checker: "missing-alchemy-checker" }));
    expect(error).toBeInstanceOf(Temporal.TemporalError);
  }),
);

live("checks even an initial state with no enabled action", () =>
  Effect.gen(function* () {
    const idle = { ...toggle, actions: [] };
    const trace = yield* run(idle);
    expect(trace).toEqual({ status: "broken", states: 1, prefix: [], cycle: [] });
    if (trace.status !== "broken") return;
    const driver = Temporal.tear(trace);
    expect(driver.choices({ state: driver.state() })).toEqual([]);
    const success = yield* run({ ...idle, property: Temporal.eventually((s) => s === 0) });
    expect(success).toEqual({ status: "checked", states: 1 });
  }),
);

live("checks the aggregate's own decisions and distinguishes progress from stuttering", () =>
  Effect.gen(function* () {
    const options = {
      initial: Lever.definition.initial,
      actions: [{ inputs: [new Trip({ id: "a" })] }],
      next: Temporal.predicted(Lever, { now: DateTime.makeUnsafe(0) }),
      property: Temporal.eventually((s: { tripped: boolean }) => s.tripped),
    };
    const unfair = yield* run(options);
    expect(unfair).toMatchObject({ status: "broken", prefix: [], cycle: [] });
    const fair = yield* run({ ...options, actions: [{ ...options.actions[0], fairness: "weak" }] });
    expect(fair).toMatchObject({ status: "checked", states: 2 });
  }),
);

live("distinguishes intermittent enablement under weak and strong fairness", () =>
  Effect.gen(function* () {
    const options = (fairness: "weak" | "strong"): Temporal.Options<number, string> => ({
      ...toggle,
      actions: [
        { inputs: ["flip"], fairness: "weak" },
        { inputs: ["send"], fairness },
      ],
      next: (state, input) =>
        state === 2 ? undefined : input === "flip" ? 1 - state : state === 1 ? 2 : undefined,
      property: Temporal.leadsTo(
        (s) => s === 0,
        (s) => s === 2,
      ),
    });
    const broken = yield* run(options("weak"));
    expect(broken.status).toBe("broken");
    if (broken.status !== "broken") return;
    expect(broken.cycle.map((step) => step.input)).toEqual(["flip", "flip"]);
    const steps = Temporal.replay(broken, 2);
    expect(steps.length).toBe(broken.prefix.length + 4);
    const driver = Temporal.tear(broken);
    const sent: string[] = [];
    const world = {
      state: driver.state(),
      hosts: { subject: { send: (input: string) => sent.push(input) } },
    };
    expect(driver.maxSteps).toBe(steps.length);
    let at = 0;
    for (const step of steps) {
      expect(driver.choices(world)).toEqual([{ action: step.input }]);
      driver.act(world, step.input);
      expect(step.before).toBe(at);
      at = 1 - at;
      expect(step.after).toBe(at);
    }
    expect(sent).toEqual(steps.map((step) => step.input));
    expect(driver.choices(world)).toEqual([]);
    expect((yield* run(options("strong"))).status).toBe("checked");
  }),
);

live("keeps the input of a fair self-loop even when two actions reach the same state", () =>
  Effect.gen(function* () {
    const result = yield* run({
      ...toggle,
      actions: [{ inputs: ["wait"], fairness: "weak" }, { inputs: ["skip"] }],
      next: () => 0,
    });
    expect(result.status).toBe("broken");
    if (result.status === "broken")
      expect(result.cycle.map((step) => step.input)).toContain("wait");
  }),
);

live("checks leadsTo again after the first success and preserves terminal stuttering", () =>
  Effect.gen(function* () {
    const failed = yield* run({
      ...toggle,
      next: (s) => (s === 0 ? 1 : undefined),
      property: Temporal.leadsTo(
        (s) => s === 1,
        (s) => s === 0,
      ),
    });
    expect(failed).toMatchObject({
      status: "broken",
      prefix: [{ input: "flip", before: 0, after: 1 }],
      cycle: [],
    });
    expect((yield* run(toggle)).status).toBe("checked");
  }),
);
