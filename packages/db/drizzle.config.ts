import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgresql://travelncz:localdevpass@localhost:5432/travelapp",
  },
  strict: true,
  verbose: true,
});
