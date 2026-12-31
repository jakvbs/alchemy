import "./validation.ts";
import {
  postgres17,
  postgresDriver,
  type,
  gen,
  now,
  defineContract,
} from "@alchemy.run/prisma/ORM";

export const contract = defineContract(
  { requiredCapabilities: [...postgres17, ...postgresDriver], extensions: {} },
  ({ field, model, rel }) => ({
    models: {
      User: model("User", {
        fields: {
          id: field.column(type.Uuid()).id().onCreate(gen.uuid(7)),
          email: field.column(type.String()).unique(),
          name: field.column(type.String()),
          createdAt: field.column(type.TimestamptzString()).default(now()),
        },
        relations: {
          posts: rel.hasMany("Post", { by: "authorId" }),
        },
      }),

      Post: model("Post", {
        fields: {
          id: field.column(type.Uuid()).id().onCreate(gen.uuid(7)),
          title: field.column(type.String()),
          authorId: field.column(type.Uuid()),
        },
        relations: {
          author: rel.belongsTo("User", { from: "authorId", to: "id" }),
        },
      }),
    },
  }),
);
