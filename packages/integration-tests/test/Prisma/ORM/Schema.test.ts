import {
  postgres17,
  postgresDriver,
  type,
  defineContract,
  enumType,
  field,
  member,
  model,
} from "@alchemy.run/prisma/ORM";
import { emitSchemas, makeSchemas, SchemaError } from "@alchemy.run/prisma/ORM/Schema";
import { expect, it } from "@alchemy.run/test";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { contract } from "./fixtures/client/contract.ts";

it.effect(
  "derives row schemas without a client and preserves nullable fields",
  () =>
    Effect.gen(function* () {
      const schemas = makeSchemas(contract);
      const row = yield* Schema.decodeUnknownEffect(schemas.public.User)({
        id: 1,
        email: "a@example.com",
        name: null,
      });
      expect(row).toEqual({ id: 1, email: "a@example.com", name: null });
      expect(Schema.is(schemas.public.User)({ id: "1", email: "a@example.com", name: null })).toBe(
        false,
      );
      expect(Schema.is(schemas.public.User)({ id: 1, email: "a@example.com" })).toBe(false);
      expect(Schema.is(schemas.public.User)({ id: 1.5, email: "a@example.com", name: null })).toBe(
        false,
      );
    }),
  { tags: ["unit", "provider:prisma", "provider:prisma:orm", "local"] },
);

it.effect(
  "maps lists and namespaces without including navigation relations",
  () =>
    Effect.sync(() => {
      const contract = defineContract(
        { requiredCapabilities: [...postgres17, ...postgresDriver], namespaces: ["auth"] },
        ({ field, model }) => ({
          models: {
            Account: model("Account", {
              namespace: "auth",
              fields: {
                id: field.column(type.Int()).id(),
                tags: field.column(type.String()).many({ elementsNullable: true }),
                name: field.column(type.String()).optional(),
              },
            }),
          },
        }),
      );
      const schemas = makeSchemas(contract);
      expect(Schema.is(schemas.auth.Account)({ id: 1, tags: ["a", null], name: null })).toBe(true);
      expect(Schema.is(schemas.auth.Account)({ id: 1, tags: [1], name: null })).toBe(false);
      expect(emitSchemas(contract)).not.toContain("Postgres");
      expect(emitSchemas(contract)).not.toContain("@prisma");
    }),
  { tags: ["unit", "provider:prisma", "provider:prisma:orm", "local"] },
);

it.effect(
  "preserves enums, bigint, decimals, bytes, temporal strings, and JSON",
  () =>
    Effect.sync(() => {
      const Status = enumType(
        "Status",
        type.String(),
        member("Active", "active"),
        member("Inactive", "inactive"),
      );
      const contract = defineContract({
        requiredCapabilities: [...postgres17, ...postgresDriver],
        enums: { Status },
        models: {
          Value: model("Value", {
            fields: {
              id: field.column(type.Int8BigInt()).id(),
              decimal: field.column(type.NumericString()),
              bytes: field.column(type.Bytea()),
              uuid: field.column(type.Uuid()),
              date: field.column(type.DateString()),
              json: field.column(type.Jsonb()),
              status: field.namedType(Status),
            },
          }),
        },
      });
      const schema = makeSchemas(contract).public.Value;
      const row = {
        id: 9007199254740993n,
        decimal: "12345678901234567890.123456",
        bytes: new Uint8Array([1]),
        date: "2026-09-18",
        uuid: "00000000-0000-0000-0000-000000000001",
        json: { nested: [null, 1, true] },
        status: "active",
      };
      expect(Schema.is(schema)(row)).toBe(true);
      expect(Schema.is(schema)({ ...row, id: 1 })).toBe(false);
      expect(Schema.is(schema)({ ...row, decimal: 1.5 })).toBe(false);
      expect(Schema.is(schema)({ ...row, decimal: "invalid" })).toBe(false);
      expect(Schema.is(schema)({ ...row, json: { invalid: undefined } })).toBe(false);
      expect(Schema.is(schema)({ ...row, status: "missing" })).toBe(false);
      expect(emitSchemas(contract)).toContain('Schema.Literals(["active","inactive"])');
    }),
  { tags: ["unit", "provider:prisma", "provider:prisma:orm", "local"] },
);

it.effect(
  "emits deterministic standalone expressions for the same contract",
  () =>
    Effect.sync(() => {
      const first = emitSchemas(contract);
      expect(first).toBe(emitSchemas(contract));
      expect(first).toContain('"name": Schema.NullOr(Schema.String)');
      expect(first).not.toContain('"posts":');
      expect(first).not.toContain('"author":');
    }),
  { tags: ["unit", "provider:prisma", "provider:prisma:orm", "local"] },
);

it.effect(
  "rejects unsupported codecs instead of silently accepting unknown rows",
  () =>
    Effect.sync(() => {
      const custom = {
        ...contract,
        domain: {
          namespaces: {
            public: {
              models: {
                Custom: {
                  fields: {
                    id: {
                      nullable: false,
                      type: { kind: "scalar" as const, codecId: "custom/id@1" },
                    },
                  },
                  relations: {},
                  storage: {},
                },
              },
            },
          },
        },
      };
      expect(() => makeSchemas(custom)).toThrow(SchemaError);
      expect(() => emitSchemas(custom)).toThrow('options.codecs["custom/id@1"]');
      const options = {
        codecs: { "custom/id@1": { schema: Schema.String, expression: "Schema.String" } },
      };
      expect(Schema.is(makeSchemas(custom, options).public.Custom)({ id: "custom" })).toBe(true);
      expect(emitSchemas(custom, options)).toContain('"id": Schema.String');
    }),
  { tags: ["unit", "provider:prisma", "provider:prisma:orm", "local"] },
);
