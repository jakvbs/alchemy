// Keep native authoring behind the ORM entrypoint so the provider stays peer-optional.
export * from "@prisma/orm-postgres/contract-builder";
export type { DescriptorCodecInput } from "@prisma/orm-postgres/relational-core/ast";
