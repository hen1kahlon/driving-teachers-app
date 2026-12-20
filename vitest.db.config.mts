import { defineConfig } from "vitest/config";
import path from "node:path";

// Runs against the local Supabase stack (`npx supabase start`).
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: { include: ["tests/db/**/*.test.ts"], testTimeout: 30_000, fileParallelism: false },
});
