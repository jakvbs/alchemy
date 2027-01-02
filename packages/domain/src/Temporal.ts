/**
 * Finite-state progress checks for pure protocols. Unlike Verify's settled-state
 * rules, these also consider runs which keep taking steps forever.
 */
import { isDeepStrictEqual } from "node:util";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Match from "effect/Match";
import * as Path from "effect/Path";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Aggregate from "./Aggregate.ts";

export class TemporalError extends Schema.TaggedError<TemporalError>()("TemporalError", {
  message: Schema.String,
}) {}

const isTemporalError = Schema.is(TemporalError);

type Predicate<S> = (state: S) => boolean;
export interface Property<S> {
  readonly trigger?: Predicate<S>;
  readonly goal: Predicate<S>;
}

/** The goal holds now or at some later step. */
export const eventually = <S>(goal: Predicate<S>): Property<S> => ({ goal });
/** Each occurrence of trigger is followed by goal, possibly at the same step. */
export const leadsTo = <S>(trigger: Predicate<S>, goal: Predicate<S>): Property<S> => ({
  trigger,
  goal,
});

export interface Action<I> {
  /** Alternative inputs of one action. Fairness applies to the group, not to each outcome. */
  readonly inputs: ReadonlyArray<I>;
  /** Weak if continuously enabled, strong if enabled infinitely often. Default: neither. */
  readonly fairness?: "weak" | "strong";
}

export interface Options<S, I> {
  readonly initial: S;
  readonly actions: ReadonlyArray<Action<I>>;
  /** Pure and deterministic over immutable data. Return undefined only for disabled inputs. */
  readonly next: (state: S, input: I) => S | undefined | TemporalError;
  readonly property: Property<S>;
  /** Fail instead of truncating the reachable graph. Defaults to 256. */
  readonly maxStates?: number;
  /** Path or program name of the everystate binary. */
  readonly checker?: string;
}

/** One instance at a fixed clock and version. A rejection is an attempted step with no state change. */
export const predicted =
  <A extends Aggregate.Any>(aggregate: A, options: Aggregate.PredictOptions) =>
  (state: Aggregate.StateOf<A>, command: Aggregate.CommandOf<A> & { readonly _tag: string }) =>
    Match.value(Aggregate.predict(aggregate, state, command, options)).pipe(
      Match.tag("Accepted", (outcome) => outcome.state as Aggregate.StateOf<A>),
      Match.tag("Rejected", () => state),
      Match.tag("Unpredictable", ({ cause }) => TemporalError.make({ message: String(cause) })),
      Match.exhaustive,
    );

export interface Step<S, I> {
  readonly input: I;
  readonly before: S;
  readonly after: S;
}

export interface Counterexample<S, I> {
  readonly status: "broken";
  readonly states: number;
  readonly prefix: ReadonlyArray<Step<S, I>>;
  /** Includes the edge back to the start of the loop. Empty for indefinite stuttering. */
  readonly cycle: ReadonlyArray<Step<S, I>>;
}
export type Report<S, I> =
  | Counterexample<S, I>
  | { readonly status: "checked"; readonly states: number };

/** A deterministic input script for a Tear host. Keep one step per command, even for equal inputs. */
export const replay = <S, I>(
  trace: Counterexample<S, I>,
  repetitions = 2,
): ReadonlyArray<Step<S, I>> => [
  ...trace.prefix,
  ...Array.from({ length: repetitions }, () => trace.cycle).flat(),
];

/**
 * Spread into a single-host @anomaly/tear/mbt test with a host named subject.
 * Tear chooses exactly one input at each step. The test owns its assertions
 * and can run the same script against a repaired implementation.
 */
export const tear = <S, I>(trace: Counterexample<S, I>, repetitions = 2) => {
  const script = replay(trace, repetitions);
  type Cursor = { cursor: number };
  return {
    state: (): Cursor => ({ cursor: 0 }),
    maxSteps: Math.max(1, script.length),
    choices: ({ state }: { state: Cursor }) => {
      const step = script[state.cursor];
      return step ? [{ action: step.input }] : [];
    },
    act: (world: { state: Cursor; hosts: { subject: { send(input: I): unknown } } }, input: I) => {
      world.hosts.subject.send(input);
      world.state.cursor++;
    },
  };
};

interface Edge<I> {
  readonly from: number;
  readonly to: number;
  readonly group: number;
  readonly input: I;
}

interface Graph<S, I> {
  readonly states: S[];
  readonly edges: Edge<I>[];
}

function explore<S, I>(options: Options<S, I>): Graph<S, I> | TemporalError {
  const max = options.maxStates ?? 256;
  if (!Number.isSafeInteger(max) || max < 1) {
    return TemporalError.make({ message: "maxStates must be a positive integer" });
  }
  const states = [options.initial];
  const edges: Edge<I>[] = [];
  for (let from = 0; from < states.length; from++) {
    for (const [group, action] of options.actions.entries()) {
      for (const input of action.inputs) {
        const after = options.next(states[from], input);
        if (after === undefined) continue;
        if (isTemporalError(after)) return after;
        let to = states.findIndex((state) => isDeepStrictEqual(state, after));
        if (to < 0) {
          if (states.length >= max) {
            return TemporalError.make({ message: `Reachable graph exceeds maxStates (${max})` });
          }
          to = states.push(after) - 1;
        }
        edges.push({ from, to, input, group });
      }
    }
  }
  return { states, edges };
}

// Only generated numeric ids enter TLA+. Record the incoming edge to disambiguate
// parallel transitions, including the closing edge omitted from the JSON trace.
// Pulse makes repeated no-ops count as action occurrences under fairness.
function render<S, I>({ states, edges }: Graph<S, I>, { actions, property }: Options<S, I>) {
  const lines = [
    "---- MODULE Progress ----",
    "VARIABLES sid, via, pulse",
    "vars == <<sid, via, pulse>>",
    "Init == sid = 0 /\\ via = 0 /\\ pulse = FALSE",
  ];
  const enabled: string[] = [];
  const fair: string[] = [];
  for (const [group, action] of actions.entries()) {
    const cases = edges.flatMap((e, i) =>
      e.group === group
        ? [`(sid = ${e.from} /\\ sid' = ${e.to} /\\ via' = ${i + 1} /\\ pulse' = ~pulse)`]
        : [],
    );
    if (!cases.length) continue;
    const name = `Act${group}`;
    lines.push(`${name} == ${cases.join(" \\/ ")}`);
    enabled.push(name);
    if (action.fairness) fair.push(`${action.fairness === "weak" ? "WF" : "SF"}_vars(${name})`);
  }
  const holds = (test: Predicate<S>) =>
    `sid \\in {${states.flatMap((s, i) => (test(s) ? [i] : [])).join(", ")}}`;
  lines.push(
    `Next == ${enabled.join(" \\/ ") || "FALSE /\\ UNCHANGED vars"}`,
    `Spec == ${["Init", "[][Next]_vars", ...fair].join(" /\\ ")}`,
    `Goal == ${holds(property.goal)}`,
    property.trigger
      ? `ProgressRule == (${holds(property.trigger)}) ~> Goal`
      : "ProgressRule == <>Goal",
    "====",
  );
  return lines.join("\n") + "\n";
}

const TraceStep = Schema.Struct({
  state: Schema.Struct({ sid: Schema.NumberFromString, via: Schema.NumberFromString }),
});

const Result = Schema.fromJsonString(
  Schema.Struct({
    status: Schema.String,
    name: Schema.optional(Schema.String),
    message: Schema.optional(Schema.String),
    distinct: Schema.optional(Schema.Int),
    loopTo: Schema.optional(Schema.Int),
    trace: TraceStep.pipe(Schema.Array, Schema.optional),
  }),
);

function read<S, I>(
  { states, edges }: Graph<S, I>,
  result: typeof Result.Type,
  code: number,
): Report<S, I> | TemporalError {
  const invalid = TemporalError.make({
    message: result.message ?? `Unexpected everystate result: ${result.status} (exit ${code})`,
  });
  if (code === 0 && result.status === "ok" && (result.distinct ?? 0) >= states.length) {
    return { status: "checked", states: states.length };
  }
  const { trace, loopTo } = result;
  if (
    code !== 13 ||
    result.status !== "liveness" ||
    result.name !== "ProgressRule" ||
    !trace?.length ||
    trace[0].state.sid !== 0 ||
    trace[0].state.via !== 0 ||
    loopTo === undefined ||
    loopTo < -1 ||
    loopTo >= trace.length
  )
    return invalid;
  const steps: Step<S, I>[] = [];
  let from = 0;
  const path = trace.slice(1);
  if (loopTo >= 0) path.push(trace[loopTo]);
  for (const {
    state: { sid, via },
  } of path) {
    const edge = edges[via - 1];
    if (!edge || edge.from !== from || edge.to !== sid) return invalid;
    steps.push({ input: edge.input, before: states[from], after: states[sid] });
    from = sid;
  }
  const split = loopTo < 0 ? steps.length : loopTo;
  return {
    status: "broken",
    states: states.length,
    prefix: steps.slice(0, split),
    cycle: steps.slice(split),
  };
}

const failure = (cause: unknown) => TemporalError.make({ message: String(cause) });

/** Check all reachable states under the supplied inputs and fairness assumptions. */
export const check = <S, I>(options: Options<S, I>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const graph = yield* Effect.try({ try: () => explore(options), catch: failure });
      if (isTemporalError(graph)) return yield* graph;
      const source = yield* Effect.try({ try: () => render(graph, options), catch: failure });
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "alchemy-progress-" });
      yield* fs.writeFileString(path.join(cwd, "Progress.tla"), source);
      yield* fs.writeFileString(
        path.join(cwd, "Progress.cfg"),
        "SPECIFICATION Spec\nCHECK_DEADLOCK FALSE\nPROPERTY ProgressRule\n",
      );
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const checker =
        options.checker ??
        (yield* Config.String("TLA_CHECKER").pipe(Config.withDefault("everystate")));
      const child = yield* spawner.spawn(
        ChildProcess.make(checker, ["-json", "-deadlock", "-workers", "1", "Progress.tla"], {
          cwd,
        }),
      );
      const [stdout, stderr, code] = yield* Effect.all(
        [
          child.stdout.pipe(Stream.decodeText(), Stream.mkString),
          child.stderr.pipe(Stream.decodeText(), Stream.mkString),
          child.exitCode,
        ],
        { concurrency: "unbounded" },
      );
      const result = yield* Schema.decodeEffect(Result)(stdout.trim()).pipe(
        Effect.mapError((cause) => failure(stderr || cause)),
      );
      const report = read(graph, result, code);
      if (isTemporalError(report)) return yield* report;
      return report;
    }),
  ).pipe(Effect.mapError((error) => (isTemporalError(error) ? error : failure(error))));
