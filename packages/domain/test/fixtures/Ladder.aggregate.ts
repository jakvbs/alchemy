import * as Domain from "@alchemy.run/domain";
import * as Schema from "effect/Schema";

export class Climbed extends Domain.Event("Climbed", { rung: Schema.Int }) {}

export class Climb extends Domain.Command("Climb", {
  input: { id: Schema.String, height: Schema.Int },
  events: [Climbed],
}) {}

/** Thirteen tests of one number: 8192 paths as written, and 14 that a number can take. */
const rungAt = (height: number): number =>
  (height > 1 ? 1 : 0) +
  (height > 2 ? 1 : 0) +
  (height > 3 ? 1 : 0) +
  (height > 4 ? 1 : 0) +
  (height > 5 ? 1 : 0) +
  (height > 6 ? 1 : 0) +
  (height > 7 ? 1 : 0) +
  (height > 8 ? 1 : 0) +
  (height > 9 ? 1 : 0) +
  (height > 10 ? 1 : 0) +
  (height > 11 ? 1 : 0) +
  (height > 12 ? 1 : 0) +
  (height > 13 ? 1 : 0);

export class Ladder extends Domain.Aggregate("Ladder", {
  id: Schema.String,
  keyOf: (command) => command.id,
  commands: [Climb],
  state: Schema.Struct({ rung: Schema.Int }),
  initial: { rung: 0 },
  decide: { Climb: (_state, { height }) => [new Climbed({ rung: rungAt(height) })] },
  evolve: { Climbed: (_state, { rung }) => ({ rung }) },
  invariants: { HasThirteenRungs: ({ rung }) => rung >= 0 && rung <= 13 },
}) {}
