import type { ClientError, PostgresDatabase } from "@alchemy.run/prisma/ORM/Postgres";
import type * as Effect from "effect/Effect";
import type { Contract } from "./fixtures/variants/generated/contract.d.ts";

export function variantTypes(
  db: PostgresDatabase<Contract, "connection-error", "connection-service">,
) {
  const bugs = db.orm.public.Task.variant("bug");
  // @ts-expect-error a variant selection does not authorize an unfiltered write
  bugs.deleteAndCount();
  const rows: Effect.Effect<
    Array<{
      id: number;
      title: string;
      type: "bug";
      severity: string;
      assigneeId: number | null;
    }>,
    ClientError | "connection-error",
    "connection-service"
  > = bugs.all();
  bugs.where((bug) => bug.severity.eq("critical"));
  bugs.orderBy((bug) => bug.severity.asc());
  // @ts-expect-error another variant's fields are unavailable
  bugs.where((bug) => bug.priority.gt(1));
  // @ts-expect-error variant names must exist on the base model
  db.orm.public.Task.variant("Missing");
  const filtered: Effect.Effect<
    { id: number; type: "bug"; severity: string } | null,
    ClientError | "connection-error",
    "connection-service"
  > = bugs.where({ title: "crash", severity: "critical" }).first({ severity: "critical" });
  bugs.first((bug) => bug.severity.eq("critical"));
  // @ts-expect-error variant fields cannot be undefined either
  bugs.where({ severity: undefined });
  // @ts-expect-error variant fields cannot be undefined either
  bugs.first({ severity: undefined }, () => {});
  // @ts-expect-error another variant's fields are unavailable in object filters
  bugs.where({ priority: 1 });
  // @ts-expect-error a variant is selected once
  db.orm.public.Task.variant("bug").variant("feature").all();
  // @ts-expect-error filtering keeps the selected variant
  bugs.where({ id: 1 }).variant("feature");
  // @ts-expect-error ordering and pagination keep the selected variant
  bugs
    .orderBy((bug) => bug.id.asc())
    .limit(1)
    .variant("feature");
  // @ts-expect-error projection keeps the selected variant
  bugs.select("id").variant("feature");
  // @ts-expect-error includes keep the selected variant
  bugs.include("assignee").variant("feature");
  // @ts-expect-error repeating the same variant is rejected too
  bugs.variant("bug");
  db.orm.public.Task.where({ id: 1 })
    .variant("bug")
    .where((bug) => bug.severity.eq("critical"));
  const included: Effect.Effect<
    Array<{
      type: "bug";
      assignee: { id: number; name: string } | null;
    }>,
    ClientError | "connection-error",
    "connection-service"
  > = bugs.include("assignee").all();
  const projected = bugs
    .include("assignee", (assignee) => assignee.select("name"))
    .select("id", "title")
    .first();
  type Projected = NonNullable<Effect.Success<typeof projected>>;
  const check = (row: Projected) => {
    const assignee: { name: string } | null = row.assignee;
    // @ts-expect-error scalar variant fields are absent after select
    row.severity;
    // @ts-expect-error only selected base fields remain
    row.type;
    return assignee;
  };
  const feature = db.orm.public.Task.variant("feature");
  // @ts-expect-error this relation belongs only to Bug
  feature.include("assignee");
  return { rows, filtered, included, projected, check };
}
