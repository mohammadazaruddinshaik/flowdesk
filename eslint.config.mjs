import { defineConfig, globalIgnores } from "eslint/config";
import coreVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

export default defineConfig([
  ...coreVitals,
  ...typescript,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "docs/**", "playwright/**", "playwright-report/**", "test-results/**", "blob-report/**"]),
]);
