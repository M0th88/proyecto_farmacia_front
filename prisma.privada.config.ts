import "dotenv/config";
import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

config({ path: ".env.migraciones.local", quiet: true });

export default defineConfig({
  schema: "prisma/privada/schema.prisma",

  migrations: {
    path: "prisma/privada/migrations",
  },

  datasource: {
    url: process.env.DATABASE_ADMIN_URL_PRIVADA ?? env("DATABASE_URL_PRIVADA"),
  },
});
