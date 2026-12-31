import {
  postgres17,
  postgresDriver,
  type,
  autoincrement,
  defineContract,
} from "@alchemy.run/prisma/ORM";

export const contract = defineContract(
  {
    requiredCapabilities: [...postgres17, ...postgresDriver],
    extensions: {},
    foreignKeyDefaults: { constraint: true, index: true },
  },
  ({ field, model, rel }) => {
    const User = model("User", {
      fields: {
        id: field.column(type.Int()).id().default(autoincrement()),
        email: field.column(type.String()).unique(),
        name: field.column(type.String()).optional(),
      },
    }).sql({ table: "user" });
    const Post = model("Post", {
      fields: {
        id: field.column(type.Int()).id().default(autoincrement()),
        title: field.column(type.String()),
        authorId: field.column(type.Int()),
      },
      relations: {
        author: rel.belongsTo(User, { from: "authorId", to: "id" }).sql({
          fk: { constraint: true, index: true },
        }),
      },
    }).sql({ table: "post" });
    return {
      models: {
        User: User.relations({ posts: rel.hasMany(Post, { by: "authorId" }) }),
        Post,
      },
    };
  },
);
