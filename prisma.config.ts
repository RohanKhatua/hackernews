import "dotenv/config";
import { defineConfig } from "prisma/config";

// Prisma CLI configuration (Prisma 7+). The runtime client passes its
// connection string through the pg driver adapter in `lib/db.ts` (Hyperdrive on
// Cloudflare Workers); this file only tells the CLI where the schema lives and
// which URL to use for migrations/introspection.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // `generate` only needs the schema, so allow it to run without a database
    // URL (CI install). CLI commands that actually connect fail with a clear
    // connection error when this is unset.
    url: process.env.DATABASE_URL ?? "",
  },
});
