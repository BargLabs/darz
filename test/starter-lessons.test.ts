// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import AjvModule from "ajv";
import { globMatches } from "../src/gates.js";
import { lineMatcher, parseLesson, scanText } from "../src/lessons.js";

const examples: Record<number, [string, string, string]> = {
1:['.github/workflows/ci.yml','      administration: read','      contents: read'],
2:['scripts/a.sh',`echo "\${name:-the project's default}"`,`[ -n "\${name}" ] || name="the default of the project"`],
3:['deploy/start.sh','if ! curl -fsS "$url" | grep -q healthy; then','body=$(curl -fsS "$url"); if ! grep -q healthy <<<"$body"; then'],
4:['scripts/check.mjs','if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();','if (realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main();'],
5:['.github/workflows/ci.yml','        run: npx some-checker@latest .','        run: npx some-checker@1.4.2 .'],
6:['.github/workflows/ci.yml','        run: pnpm test 2>&1 | tail -20','        run: pnpm test'],
7:['test/record.test.ts','  if (record) expect(problems(record)).toEqual([]);','  expect(record).toBeDefined();'],
8:['src/text.ts','const LINE_BREAK = /[\\n\\r'+String.fromCodePoint(0x2028)+']/u;','const LINE_BREAK = /[\\n\\r\\u{2028}\\u{2029}]/u;'],
10:['src/clone.ts','const url = `https://x-access-token:${token}@github.com/${repo}.git`;','const url = `https://github.com/${repo}.git`;'],
11:['scripts/wait.sh','state=$(gh pr view "$n" --json state 2>&1)','state=$(gh pr view "$n" --json state 2>"$err")'],
12:['test/redact.test.ts','const token = "ghp_'+'x'.repeat(36)+'";','const token = ["ghp", "_", "x".repeat(36)].join("");'],
13:['scripts/checkpoint.sh','git commit --no-verify -m "wip"','git commit -m "wip"'],
14:['.claude/settings.json','      "Bash(bash scripts/*)",','      "Bash(bash scripts/check.sh:*)",'],
15:['.github/workflows/lint.yml','        if: ${{ false }}','        if: github.event_name == \'push\'']};

const ids: Record<number, string> = Object.fromEntries([{"n": 1, "id": "github-token-no-administration-permission"}, {"n": 2, "id": "shell-default-without-apostrophe"}, {"n": 3, "id": "no-piped-grep-quiet"}, {"n": 4, "id": "entry-point-check-uses-real-paths"}, {"n": 5, "id": "ci-tools-at-exact-version"}, {"n": 6, "id": "no-check-piped-to-tail-or-head"}, {"n": 7, "id": "no-conditional-expect"}, {"n": 8, "id": "no-raw-line-separators-in-source"}, {"n": 10, "id": "no-token-in-clone-url"}, {"n": 11, "id": "no-stderr-in-parsed-json"}, {"n": 12, "id": "no-credential-shaped-literals"}, {"n": 13, "id": "no-hook-bypass-in-scripts"}, {"n": 14, "id": "no-agent-wildcard-script-execution"}, {"n": 15, "id": "no-switched-off-workflow-step"}].map((entry) => [entry.n, entry.id]));
const root = new URL("../lessons/starter/", import.meta.url);
const schema = JSON.parse(readFileSync(new URL("../schema/lesson-0.2.schema.json", import.meta.url), "utf8"));
const validate = new AjvModule.default({ allErrors: true, strict: false }).compile(schema);

describe("starter lessons", () => {
  it("contains exactly the reviewed lessons", () => {
    expect(readdirSync(root).sort()).toEqual(Object.values(ids).map((id) => `${id}.json`).sort());
  });
  for (const [number, id] of Object.entries(ids)) {
    it(`${id}: validates and checks both examples`, () => {
      const filename = `${id}.json`;
      const text = readFileSync(new URL(filename, root), "utf8");
      const value = JSON.parse(text);
      expect(validate(value), JSON.stringify(validate.errors)).toBe(true);
      const parsed = parseLesson(text, filename);
      expect(parsed).toHaveProperty("lesson");
      if (!("lesson" in parsed)) throw new Error(parsed.problem);
      expect(parsed.lesson.owner).toBe("@your-org/your-team");
      expect(parsed.lesson.check.paths.length).toBeGreaterThan(0);
      for (const glob of parsed.lesson.check.paths) {
        expect(glob).not.toMatch(/^(?:forbid|require|regex|literal)$/);
        expect(glob).toMatch(/[/*\.]/);
      }
      const [path, fails, passes] = examples[Number(number)]!;
      expect(parsed.lesson.check.paths.some((glob) => globMatches(glob, path))).toBe(true);
      const match = lineMatcher(parsed.lesson.check);
      expect(scanText(fails, match)).toEqual({ state: "scanned", lines: [1] });
      expect(scanText(passes, match)).toEqual({ state: "scanned", lines: [] });
    });
  }
});
