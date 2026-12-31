import * as Docker from "@alchemy.run/docker";
import * as Neon from "@alchemy.run/neon";
import * as Prisma from "@alchemy.run/prisma";
import { readMigrationPackages } from "@alchemy.run/prisma/ORM/internal";
import * as SQL from "@alchemy.run/sql/Postgres";
import { expect } from "@alchemy.run/test";
import * as Test from "@alchemy.run/test/Alchemy";
import * as Output from "alchemy/Output";
import * as Stack from "alchemy/Stack";
import { State, inMemoryState } from "alchemy/State";
import { exec } from "alchemy/Util/exec";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import { ChildProcess } from "effect/process";
import * as Redacted from "effect/Redacted";
import * as Result from "effect/Result";

const { test } = Test.make({
  providers: Layer.mergeAll(Prisma.providers(), Neon.providers()),
});

const { test: local } = Test.make({
  providers: Layer.mergeAll(Prisma.providers(), Docker.providers()),
  state: inMemoryState(),
});

const HOOK_TIMEOUT = 300_000;

const CONFIG_SOURCE = `
import { defineConfig as ormConfig } from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

export default definePrismaConfig({
  orm: ormConfig({
    contract: "./contract.prisma",
    output: "./generated",
  }),
});
`;

const CONTRACT_SOURCE = `// use prisma-8

capabilities {
  +postgres17
  +postgresDriver
}

model User {
  id    Int     @id @default(autoincrement())
  email String  @unique
  name  String?

  @@map("user")
}
`;

const DRIFTED_CONTRACT_SOURCE =
  CONTRACT_SOURCE +
  `
model Post {
  id    Int    @id @default(autoincrement())
  title String

  @@map("post")
}
`;

const stageWorkspace = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  // Stage inside the repo (not the OS temp dir): prisma.config.ts
  // imports `@prisma/orm-postgres/config`, resolved by walking up from the
  // config file to the workspace node_modules.
  const cwd = yield* Effect.sync(() => process.cwd());
  const tempParent = path.join(cwd, ".alchemy", "tmp");
  yield* fs.makeDirectory(tempParent, { recursive: true });
  const root = yield* fs.makeTempDirectoryScoped({
    directory: tempParent,
    prefix: "alchemy-prisma-migrate-test-",
  });
  yield* fs.writeFileString(path.join(root, "prisma.config.ts"), CONFIG_SOURCE);
  const contractPath = path.join(root, "contract.prisma");
  yield* fs.writeFileString(contractPath, CONTRACT_SOURCE);
  return {
    root,
    contractPath,
    configPath: path.join(root, "prisma.config.ts"),
  };
});

/** Out-of-band observation of the migrated database via a raw pg client. */
const queryTables = (url: Redacted.Redacted<string>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const sql = yield* SQL.Postgres({ url });
      const rows = yield* sql<{ table_name: string }>`
        select table_name from information_schema.tables
        where table_schema = 'public'
      `;
      return rows.map((row) => row.table_name).sort();
    }),
  );

const queryMarker = (url: Redacted.Redacted<string>) =>
  Effect.scoped(
    Effect.gen(function* () {
      const sql = yield* SQL.Postgres({ url });
      const rows = yield* sql<{ core_hash: string }>`
        select core_hash from prisma.signatures where space = 'app'
      `;
      return rows[0]?.core_hash;
    }),
  );

const getStatus = Effect.fn(function* (fqn: string) {
  const state = yield* yield* State;
  const stk = yield* Stack.Stack;
  const s = yield* state.get({ stack: stk.name, stage: stk.stage, fqn });
  return s?.status;
});

local.provider(
  "an explicit backfill preserves existing names and converges on PostgreSQL",
  (stack) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const ws = yield* stageWorkspace;
      const deploy = () =>
        stack.deploy(
          Effect.gen(function* () {
            const db = yield* Docker.Container("postgres", {
              image: "postgres:17-alpine",
              environment: { POSTGRES_PASSWORD: "alchemy" },
              ports: [{ external: 0, internal: 5432, hostIp: "127.0.0.1" }],
              start: true,
            });
            const url = db.ports.pipe(
              Output.map((ports) =>
                Redacted.make(
                  `postgres://postgres:alchemy@127.0.0.1:${ports["5432/tcp"]}/postgres`,
                ),
              ),
            );
            const contract = yield* Prisma.Contract("contract", { config: ws.configPath });
            const migrate = yield* Prisma.Migrate("migrate", { url, contract });
            return { url, contract, migrate };
          }),
        );

      const initial = yield* deploy();
      const sql = yield* SQL.Postgres({ url: initial.url });
      yield* sql`insert into "user" (email, name) values ('a@example.com', null), ('b@example.com', 'Bea')`;
      const rows = () => sql<{ name: string | null }>`select name from "user" order by email`;
      yield* fs.writeFileString(ws.contractPath, CONTRACT_SOURCE.replace("String?", "String"));
      const blocked = yield* Effect.result(deploy());
      expect(Result.isFailure(blocked)).toBe(true);
      if (Result.isFailure(blocked)) expect(String(blocked.failure)).toContain("placeholder");
      expect(yield* rows()).toEqual([{ name: null }, { name: "Bea" }]);
      expect(yield* queryMarker(initial.url)).toBe(initial.contract.contractHash);

      // Fill the generated slots as the author would, then emit the migration package.
      const dir = path.join(ws.root, "migrations");
      const packages = yield* readMigrationPackages(dir);
      const pending = packages.find((pkg) => pkg.from === initial.contract.contractHash);
      expect(pending?.opsEmpty).toBe(true);
      const file = path.join(dir, "app", pending!.dirName, "migration.ts");
      const source = yield* fs.readFileString(file);
      yield* fs.writeFileString(
        file,
        source
          .replace(
            "export default class",
            `import postgres, { contractFromJson } from "@prisma/orm-postgres/static";
const { sql: db } = postgres({ contract: contractFromJson<End>(endContract) });
export default class`,
          )
          .replace(
            "placeholder('User.name:check')",
            'db.public.user.select("id").where((f, fn) => fn.eq(f.name, null)).limit(1)',
          )
          .replace(
            "placeholder('User.name:run')",
            'db.public.user.update({ name: "Anonymous" }).where((f, fn) => fn.eq(f.name, null))',
          ),
      );
      const emitted = yield* exec(ChildProcess.make("node", [file], { cwd: ws.root }));
      expect(emitted.exitCode).toBe(0);

      const updated = yield* deploy();
      expect(updated.migrate.markerHash).toBe(pending!.to);
      expect(yield* queryMarker(initial.url)).toBe(pending!.to);
      expect(yield* rows()).toEqual([{ name: "Anonymous" }, { name: "Bea" }]);
      const columns = yield* sql<{ is_nullable: string }>`
        select is_nullable from information_schema.columns
        where table_schema = 'public' and table_name = 'user' and column_name = 'name'
      `;
      expect(columns).toEqual([{ is_nullable: "NO" }]);
      yield* sql`update "user" set name = 'Ada' where email = 'a@example.com'`;
      const repeated = yield* deploy();
      expect(repeated.migrate.markerHash).toBe(updated.migrate.markerHash);
      expect(yield* rows()).toEqual([{ name: "Ada" }, { name: "Bea" }]);
      expect(yield* readMigrationPackages(dir)).toHaveLength(2);
    }).pipe(Effect.scoped),
  {
    tags: [
      "provider:prisma",
      "provider:prisma:orm",
      "provider:docker",
      "provider:docker:container",
      "local",
    ],
    timeout: HOOK_TIMEOUT,
  },
);

test.provider(
  "applies planned migrations to a Neon branch and converges",
  (stack) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const ws = yield* stageWorkspace;

      yield* stack.destroy();

      const deployStack = () =>
        stack.deploy(
          Effect.gen(function* () {
            const contract = yield* Prisma.Contract("app-contract", {
              config: ws.configPath,
            });
            const project = yield* Neon.Project("PrismaMigrateProject");
            const branch = yield* Neon.Branch("PrismaMigrateBranch", {
              project,
            });
            const migrate = yield* Prisma.Migrate("app-migrate", {
              url: branch.connectionUri,
              contract,
            });
            return { contract, branch, migrate };
          }),
        );

      // 1. Greenfield: plans the initial package and bootstraps the database.
      const initial = yield* deployStack();
      expect(initial.migrate.markerHash).toEqual(initial.contract.contractHash);

      const tables = yield* queryTables(initial.branch.connectionUri);
      expect(tables).toContain("user");
      expect(tables).not.toContain("post");
      expect(yield* queryMarker(initial.branch.connectionUri)).toEqual(
        initial.contract.contractHash,
      );

      // 2. Re-deploy with no drift: both resources are noops.
      yield* deployStack();
      expect(yield* getStatus("app-contract")).toEqual("created");
      expect(yield* getStatus("app-migrate")).toEqual("created");

      // 3. Contract drift: a new package is planned and applied in one deploy.
      yield* fs.writeFileString(ws.contractPath, DRIFTED_CONTRACT_SOURCE);
      yield* Effect.sleep("1 second");

      const drifted = yield* deployStack();
      expect(yield* getStatus("app-migrate")).toEqual("updated");
      expect(drifted.migrate.markerHash).toEqual(drifted.contract.contractHash);
      expect(drifted.migrate.markerHash).not.toEqual(initial.migrate.markerHash);

      const driftedTables = yield* queryTables(drifted.branch.connectionUri);
      expect(driftedTables).toContain("user");
      expect(driftedTables).toContain("post");
      expect(yield* queryMarker(drifted.branch.connectionUri)).toEqual(
        drifted.contract.contractHash,
      );

      // 4. Destroy never unwinds the database: the branch is deleted with the
      // stack (Neon owns it), but Migrate's delete itself is a no-op — pinned
      // here by the destroy completing even though tables exist.
      yield* stack.destroy();
    }).pipe(Effect.scoped),
  {
    tags: [
      "provider:neon",
      "provider:neon:branch",
      "provider:neon:project",
      "provider:prisma",
      "provider:prisma:orm",
      "live",
    ],
    timeout: HOOK_TIMEOUT,
  },
);
