#!/usr/bin/env -S node
import { Migration, MigrationCLI, col, fn, primaryKey, sql } from "@prisma/orm-postgres/migration";
import type { Contract as End } from "../../snapshots/c95d67a5ba79f62de35efecead80be5030f5ef2c78ac430f16d7ad8bd937896c/contract";
import endContract from "../../snapshots/c95d67a5ba79f62de35efecead80be5030f5ef2c78ac430f16d7ad8bd937896c/contract.json" with { type: "json" };

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: "public" }),
      this.createTable({
        schema: "public",
        table: "Post",
        columns: [
          col("authorId", "uuid", { notNull: true, codecRef: { codecId: "pg/uuid@1" } }),
          col("id", "uuid", { notNull: true, codecRef: { codecId: "pg/uuid@1" } }),
          col("title", "text", { notNull: true, codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "User",
        columns: [
          col("createdAt", "timestamptz", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: "pg/timestamptz-string@1" },
          }),
          col("email", "text", { notNull: true, codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", { notNull: true, codecRef: { codecId: "pg/uuid@1" } }),
          col("name", "text", { notNull: true, codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.addUnique({
        schema: "public",
        table: "User",
        constraint: "User_email_key",
        columns: ["email"],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
