import { spawnSync } from "node:child_process";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(import.meta.dirname, "../.env.test") });

const databaseUrl = process.env.DATABASE_URL ?? "";
const baseUrl = databaseUrl.split("?")[0] ?? "";

if (!baseUrl.endsWith("_test")) {
  console.error(
    `Refusing to run test migrations: DATABASE_URL must end with "_test" (got "${databaseUrl ? "<redacted>" : "<empty>"}").`,
  );
  process.exit(1);
}

const result = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
