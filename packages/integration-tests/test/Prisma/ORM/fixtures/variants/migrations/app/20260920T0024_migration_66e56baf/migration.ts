#!/usr/bin/env -S node
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  primaryKey,
  sql,
} from "@prisma/orm-postgres/migration";
import type { Contract as End } from "../../snapshots/974f99b545be2bd4c77cc137a0fb8f17b1c16e2a69abcdc41c5d70f5472de27a/contract";
import endContract from "../../snapshots/974f99b545be2bd4c77cc137a0fb8f17b1c16e2a69abcdc41c5d70f5472de27a/contract.json" with { type: "json" };

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: "public" }),
      this.createTable({
        schema: "public",
        table: "assignee",
        columns: [
          col("id", "SERIAL", { notNull: true, codecRef: { codecId: "pg/int4@1" } }),
          col("name", "text", { notNull: true, codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "features",
        columns: [
          col("id", "int4", { notNull: true, codecRef: { codecId: "pg/int4@1" } }),
          col("priority", "int4", { notNull: true, codecRef: { codecId: "pg/int4@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "tasks",
        columns: [
          col("assigneeId", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("id", "SERIAL", { notNull: true, codecRef: { codecId: "pg/int4@1" } }),
          col("severity", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("title", "text", { notNull: true, codecRef: { codecId: "pg/text@1" } }),
          col("type", "text", { notNull: true, codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [
          primaryKey(["id"]),
          checkExpression(
            "tasks_severity_required_0acaa756",
            sql`"type" NOT IN ('bug') OR "severity" IS NOT NULL`,
          ),
          checkExpression("tasks_type_check_cda3f5e7", sql`"type" IN ('bug', 'feature')`),
        ],
      }),
      this.createIndex({
        schema: "public",
        table: "tasks",
        index: "tasks_assigneeId_idx_fd12ae38",
        columns: ["assigneeId"],
      }),
      this.addForeignKey({
        schema: "public",
        table: "features",
        foreignKey: {
          name: "features_id_fkey",
          columns: ["id"],
          references: { schema: "public", table: "tasks", columns: ["id"] },
          onDelete: "cascade",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "tasks",
        foreignKey: {
          name: "tasks_assigneeId_fkey",
          columns: ["assigneeId"],
          references: { schema: "public", table: "assignee", columns: ["id"] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
