import * as Domain from "@alchemy.run/domain";
import * as Schema from "effect/Schema";

export const MAX_SKEW_MS = 60_000;

export class QuoteRecorded extends Domain.Event("QuoteRecorded", {
  observedAtMs: Schema.Int,
  priceUsdCents: Schema.Int,
}) {}

export class InvalidPrice extends Domain.Rejection("InvalidPrice", {}) {}

export class FutureQuote extends Domain.Rejection("FutureQuote", { maxAllowedMs: Schema.Int }) {}

export class RecordQuote extends Domain.Command("RecordQuote", {
  input: {
    id: Schema.String,
    nowMs: Schema.Int,
    observedAtMs: Schema.Int,
    priceUsdCents: Schema.Int,
  },
  events: [QuoteRecorded],
  rejects: [InvalidPrice, FutureQuote],
}) {}

const State = Schema.Struct({
  observedAtMs: Schema.NullOr(Schema.Int),
  priceUsdCents: Schema.Int,
});

interface Handled {
  readonly before: typeof State.Type;
  readonly command: RecordQuote;
  readonly events: ReadonlyArray<QuoteRecorded>;
  readonly rejection: InvalidPrice | FutureQuote | undefined;
}

const acceptable = (command: RecordQuote) =>
  command.priceUsdCents >= 0 && command.observedAtMs <= command.nowMs + MAX_SKEW_MS;

/** What each handled command owes, whether it records, does nothing or refuses. */
const outcomes = {
  RecordsExactlyCurrentQuotes: ({ before, command, events }: Handled) => {
    const current = before.observedAtMs === null || command.observedAtMs >= before.observedAtMs;
    return events.length === (acceptable(command) && current ? 1 : 0);
  },
  RefusesExactlyUnacceptableQuotes: ({ command, rejection }: Handled) =>
    (rejection === undefined) === acceptable(command),
};

const definition = {
  id: Schema.String,
  state: State,
  initial: { observedAtMs: null, priceUsdCents: 0 },
  commands: [RecordQuote],
} as const;

const recorded = (command: RecordQuote) => [
  new QuoteRecorded({
    observedAtMs: command.observedAtMs,
    priceUsdCents: command.priceUsdCents,
  }),
];

const evolve = {
  QuoteRecorded: (_: typeof State.Type, event: QuoteRecorded) => ({
    observedAtMs: event.observedAtMs,
    priceUsdCents: event.priceUsdCents,
  }),
};

/** Keeps every rule: a tie is recorded, an older quote is a no-op, a bad one is refused. */
export class QuoteOutcome extends Domain.Aggregate("QuoteOutcome", {
  ...definition,
  keyOf: (command) => command.id,
  decide: {
    RecordQuote: (state, command) => {
      if (command.priceUsdCents < 0) return new InvalidPrice();
      const maxAllowedMs = command.nowMs + MAX_SKEW_MS;
      if (command.observedAtMs > maxAllowedMs) return new FutureQuote({ maxAllowedMs });
      if (state.observedAtMs !== null && command.observedAtMs < state.observedAtMs) return [];
      return recorded(command);
    },
  },
  evolve,
  // False of a no-op and of a refusal: it holds only while no transition is asked of either.
  transitions: { AStepRecords: ({ events }) => events.length > 0 },
  outcomes: {
    RecordsExactlyCurrentQuotes: outcomes.RecordsExactlyCurrentQuotes,
    RefusesExactlyUnacceptableQuotes: outcomes.RefusesExactlyUnacceptableQuotes,
    NoEventKeepsTheState: ({ before, after, events }) =>
      events.length > 0 ||
      (after.observedAtMs === before.observedAtMs && after.priceUsdCents === before.priceUsdCents),
    ARefusalSaysWhy: ({ command, rejection }) => {
      if (rejection === undefined) return true;
      return rejection._tag === "FutureQuote"
        ? rejection.maxAllowedMs === command.nowMs + MAX_SKEW_MS
        : command.priceUsdCents < 0;
    },
  },
}) {}

/** Drops a quote observed at the same time as the last one. */
export class TieDropped extends Domain.Aggregate("TieDropped", {
  ...definition,
  keyOf: (command) => command.id,
  decide: {
    RecordQuote: (state, command) => {
      if (command.priceUsdCents < 0) return new InvalidPrice();
      const maxAllowedMs = command.nowMs + MAX_SKEW_MS;
      if (command.observedAtMs > maxAllowedMs) return new FutureQuote({ maxAllowedMs });
      if (state.observedAtMs !== null && command.observedAtMs <= state.observedAtMs) return [];
      return recorded(command);
    },
  },
  evolve,
  outcomes: {
    RecordsExactlyCurrentQuotes: outcomes.RecordsExactlyCurrentQuotes,
    RefusesExactlyUnacceptableQuotes: outcomes.RefusesExactlyUnacceptableQuotes,
  },
}) {}

/** Refuses a quote exactly at the allowed skew. */
export class BoundaryRefused extends Domain.Aggregate("BoundaryRefused", {
  ...definition,
  keyOf: (command) => command.id,
  decide: {
    RecordQuote: (state, command) => {
      if (command.priceUsdCents < 0) return new InvalidPrice();
      const maxAllowedMs = command.nowMs + MAX_SKEW_MS;
      if (command.observedAtMs >= maxAllowedMs) return new FutureQuote({ maxAllowedMs });
      if (state.observedAtMs !== null && command.observedAtMs < state.observedAtMs) return [];
      return recorded(command);
    },
  },
  evolve,
  outcomes: {
    RecordsExactlyCurrentQuotes: outcomes.RecordsExactlyCurrentQuotes,
    RefusesExactlyUnacceptableQuotes: outcomes.RefusesExactlyUnacceptableQuotes,
  },
}) {}

/** Refuses an older quote, which is to be a no-op. No event is recorded either way. */
export class StaleRefused extends Domain.Aggregate("StaleRefused", {
  ...definition,
  keyOf: (command) => command.id,
  decide: {
    RecordQuote: (state, command) => {
      if (command.priceUsdCents < 0) return new InvalidPrice();
      const maxAllowedMs = command.nowMs + MAX_SKEW_MS;
      if (command.observedAtMs > maxAllowedMs) return new FutureQuote({ maxAllowedMs });
      if (state.observedAtMs !== null && command.observedAtMs < state.observedAtMs)
        return new FutureQuote({ maxAllowedMs });
      return recorded(command);
    },
  },
  evolve,
  outcomes: {
    RecordsExactlyCurrentQuotes: outcomes.RecordsExactlyCurrentQuotes,
    RefusesExactlyUnacceptableQuotes: outcomes.RefusesExactlyUnacceptableQuotes,
  },
}) {}

export class Feed extends Domain.Model("Feed", {
  aggregates: [BoundaryRefused],
}) {}

export class FeedApi extends Domain.Api("FeedApi", {
  model: Feed,
  commands: ["RecordQuote"],
  views: [],
  streams: [],
  queries: [],
}) {}
