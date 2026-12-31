import type {
  defineContract,
  postgres17,
  postgresDriver,
} from "@prisma/orm-postgres/contract-builder";
import type { ExtractTypeMapsFromContract } from "@prisma/orm-postgres/family-contract/types";

/** Use the same aggregate descriptors as Prisma's native authoring API. */
export type PostgresAggregateTypes = ExtractTypeMapsFromContract<
  ReturnType<typeof defineContract<readonly [...typeof postgres17, ...typeof postgresDriver]>>
>["aggregateTypes"];
