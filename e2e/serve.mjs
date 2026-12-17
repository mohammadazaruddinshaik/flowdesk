import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { spawn } from "node:child_process";
import { resolve } from "node:path";

// Never compete with the developer's .next/dev lock or rewrite their tsconfig.
const local = parseEnv(readFileSync(".env.local", "utf8"));
if (local.FLOWDESK_MODE !== "supabase" ||
    !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(local.NEXT_PUBLIC_SUPABASE_URL ?? "") ||
    !local.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_")) {
  throw new Error("Live tests require managed Supabase mode and a publishable key in .env.local.");
}
const dir = resolve("playwright/.server");
mkdirSync(dir, { recursive: true });
const app = mkdtempSync(dir + "/run-");
process.once("exit", () => rmSync(app, { recursive: true, force: true }));
for (const file of ["src", "tsconfig.json", "postcss.config.mjs", "package.json"]) {
  cpSync(file, app + "/" + file, { recursive: true, filter: path => !/\.test\.tsx?$/.test(path) });
}
writeFileSync(app + "/next.config.mjs", "export default { devIndicators: false };\n");

const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
for (const key of ["FLOWDESK_MODE", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "AI_API_KEY", "AI_MODEL"]) {
  env[key] = local[key] ?? "";
}
const server = spawn(process.execPath, [
  resolve("node_modules/next/dist/bin/next"), "dev", "--webpack", "--hostname", "127.0.0.1", "--port", "3219",
], { cwd: app, env, stdio: ["ignore", "ignore", "pipe"] });

// Do not forward raw provider errors, environment settings or requests.
server.stderr.on("data", chunk => {
  const code = String(chunk).match(/\b(EPERM|EACCES|EADDRINUSE|ENOTFOUND|ECONNREFUSED)\b/)?.[1];
  if (code) console.error("Dedicated Next server:", code);
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
server.once("exit", code => { process.exitCode = code ?? 1; });
