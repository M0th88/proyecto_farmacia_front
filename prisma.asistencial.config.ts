import "dotenv/config";
import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

config({ path: ".env.migraciones.local", quiet: true });

export default defineConfig({
  schema: "prisma/asistencial/schema.prisma",

  migrations: {
    path: "prisma/asistencial/migrations",
  },

  datasource: {
    url:
      process.env.DATABASE_ADMIN_URL_ASISTENCIAL ??
      env("DATABASE_URL_ASISTENCIAL"),
  },
});
