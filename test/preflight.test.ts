// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(root, "scripts", "preflight_fast.sh");

// Runs a copy of the script in a scratch repository whose package.json has the given scripts.
const made: string[] = [];
function runIn(scripts: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "darz-preflight-"));
  made.push(dir);
  cpSync(join(root, "scripts"), join(dir, "scripts"), { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "x", private: true, scripts }));
  return spawnSync("bash", [join(dir, "scripts", "preflight_fast.sh")], { cwd: dir, encoding: "utf8" });
}

afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("scripts/preflight_fast.sh", () => {
  it("is executable and names the typecheck as its check", () => {
    expect(statSync(script).mode & 0o111).not.toBe(0);
    expect(readFileSync(script, "utf8")).toMatch(/^pnpm run typecheck$/m);
  });

  it("runs the typecheck script and passes when it passes", () => {
    const r = runIn({ typecheck: "echo preflight-typecheck-ran" });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("preflight-typecheck-ran");
  });

  it("fails when the typecheck fails", () => {
    const r = runIn({ typecheck: "exit 2" });
    expect(r.status).not.toBe(0);
  });

  it("refuses, without running anything, when package.json has no typecheck script", () => {
    const r = runIn({ test: "echo preflight-test-ran" });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("has no 'typecheck' script");
    expect(r.stdout).not.toContain("preflight-test-ran");
  });
});
