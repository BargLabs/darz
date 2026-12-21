// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// bin.ts is where the gh sign-in reaches the shipped binary. The CLI tests inject their own
// ghToken, so without this guard the binary could stop asking gh with every test still green
// (when this test was added, removing the wiring left all 717 other tests passing).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");

describe("the binary asks gh for a token", () => {
  for (const file of ["src/bin.ts", "dist/bin.js"]) {
    it(`${file} imports ghAuthToken and passes it to main as ghToken`, () => {
      const text = readFileSync(join(root, file), "utf8");
      expect(text).toMatch(/import\s*\{\s*ghAuthToken\s*\}\s*from\s*"\.\/gh-token\.js"/);
      expect(text).toMatch(/ghToken:\s*\(host\)\s*=>\s*ghAuthToken\(host\)/);
    });
  }
});

describe("the binary runs cejel attest as a separate program", () => {
  for (const file of ["src/bin.ts", "dist/bin.js"]) {
    it(`${file} imports spawnCejel and passes it to main as runCejel`, () => {
      const text = readFileSync(join(root, file), "utf8");
      expect(text).toMatch(/import\s*\{\s*spawnCejel\s*\}\s*from\s*"\.\/cejel\.js"/);
      expect(text).toMatch(/runCejel:\s*\(args\)\s*=>\s*spawnCejel\(args\)/);
    });
  }
});

describe("the binary runs dunstan check as a separate program", () => {
  for (const file of ["src/bin.ts", "dist/bin.js"]) {
    it(`${file} imports spawnDunstan and passes it to main as runDunstan, with the environment main gives`, () => {
      const text = readFileSync(join(root, file), "utf8");
      expect(text).toMatch(/import\s*\{\s*spawnDunstan\s*\}\s*from\s*"\.\/dunstan\.js"/);
      expect(text).toMatch(/runDunstan:\s*\(args,\s*env\)\s*=>\s*spawnDunstan\(args,\s*env\)/);
    });
  }
});
