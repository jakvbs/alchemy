#!/usr/bin/env -S node
import { Migration, MigrationCLI, col, primaryKey } from "@prisma/orm-postgres/migration";
import type { Contract as End } from "../../snapshots/77cc9c231a6b63a4d2d5ea53332cf17aa22ce7705ea015d3579cdd35feae27a7/contract";
import endContract from "../../snapshots/77cc9c231a6b63a4d2d5ea53332cf17aa22ce7705ea015d3579cdd35feae27a7/contract.json" with { type: "json" };

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: "public" }),
      this.createTable({
        schema: "public",
        table: "post",
        columns: [
          col("authorId", "int4", { notNull: true, codecRef: { codecId: "pg/int4@1" } }),
          col("id", "SERIAL", { notNull: true, codecRef: { codecId: "pg/int4@1" } }),
          col("title", "text", { notNull: true, codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "user",
        columns: [
          col("email", "text", { notNull: true, codecRef: { codecId: "pg/text@1" } }),
          col("id", "SERIAL", { notNull: true, codecRef: { codecId: "pg/int4@1" } }),
          col("name", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.addUnique({
        schema: "public",
        table: "user",
        constraint: "user_email_key",
        columns: ["email"],
      }),
      this.createIndex({
        schema: "public",
        table: "post",
        index: "post_authorId_idx_e47547ed",
        columns: ["authorId"],
      }),
      this.addForeignKey({
        schema: "public",
        table: "post",
        foreignKey: {
          name: "post_authorId_fkey",
          columns: ["authorId"],
          references: { schema: "public", table: "user", columns: ["id"] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
