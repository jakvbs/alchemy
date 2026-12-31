#!/usr/bin/env -S node
import { Migration, MigrationCLI, col, primaryKey } from "@prisma/orm-postgres/migration";
import type { Contract as End } from "../../snapshots/0a7ac8c16e32ce8fb6123d793fc08e9198e1894b20cf8e0e3025de498492eedc/contract";
import endContract from "../../snapshots/0a7ac8c16e32ce8fb6123d793fc08e9198e1894b20cf8e0e3025de498492eedc/contract.json" with { type: "json" };

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: "public" }),
      this.createTable({
        schema: "public",
        table: "widget",
        columns: [
          col("id", "SERIAL", { notNull: true, codecRef: { codecId: "pg/int4@1" } }),
          col("name", "text", { notNull: true, codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
