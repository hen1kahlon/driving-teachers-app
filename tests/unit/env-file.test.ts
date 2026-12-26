import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { withSetting } from "@/lib/connections/env-file";

it("sets one line, keeps the notes, and the value comes back as it was", () => {
  let text = readFileSync(".env.worker.example", "utf8");
  const values = { SONIOX_API_KEY: "a+b/c==", SUPABASE_SECRET_KEY: "x#y$z \"q\"", ADDED: "new" };
  for (const [k, v] of Object.entries(values)) text = withSetting(text, k, v);
  text = withSetting(text, "SONIOX_API_KEY", values.SONIOX_API_KEY);
  const file = join(mkdtempSync(join(tmpdir(), "env-")), "x");
  writeFileSync(file, text);
  expect(parseEnv(readFileSync(file, "utf8"))).toMatchObject({ ...values, FONTS_DIR: "./worker/fonts" });
  expect(text.match(/^SONIOX_API_KEY=/gm)).toHaveLength(1);
  expect(text).toContain("# Folder with the Heebo font files");
});

it("refuses a value that would add a line, and a name that is not one", () => {
  expect(() => withSetting("", "A", "x\nB=1")).toThrow("bad_setting");
  expect(() => withSetting("", "a b", "x")).toThrow("bad_setting");
});