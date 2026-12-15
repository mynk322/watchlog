import { spawnSync } from "node:child_process";
import nextEnv from "@next/env";

// Match Next's production .env* resolution before deciding whether migrations are required.
nextEnv.loadEnvConfig(process.cwd(), false);

// A secret-free preview is discovery-only. Production keeps the migration gate.
if (!process.env.DATABASE_URL && process.env.VERCEL_ENV === "production") {
  console.error("Production requires DATABASE_URL; migrations were not run.");
  process.exit(1);
}
const steps = process.env.DATABASE_URL
  ? [["prisma", "migrate", "deploy"], ["next", "build"]]
  : [["next", "build"]];
if (!process.env.DATABASE_URL) console.log("Building guest discovery preview without account services.");
for (const args of steps) {
  const result = spawnSync("npx", ["--no-install", ...args], { stdio: "inherit", env: process.env });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
