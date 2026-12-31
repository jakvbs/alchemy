import "./validation.ts";
import {
  postgres17,
  postgresDriver,
  type,
  autoincrement,
  defineContract,
} from "@alchemy.run/prisma/ORM";

export const contract = defineContract(
  { requiredCapabilities: [...postgres17, ...postgresDriver], extensions: {} },
  ({ field, model }) => ({
    models: {
      Widget: model("Widget", {
        fields: {
          id: field.column(type.Int()).id().default(autoincrement()),
          name: field.column(type.String()),
        },
      }).sql({ table: "widget" }),
    },
  }),
);
