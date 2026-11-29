// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// Lesson format 0.2 adds who answers for a lesson (owner) and what kind of
// lesson it is (kind), marked by "format": "darz-lesson-0.2". A file without
// "format" is format 0.1, as released, and stays valid. schema/lesson-0.2.schema.json
// and parseLesson must both say no to what they cannot accept.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import AjvModule from "ajv";
import addFormatsModule from "ajv-formats";
import { describe, expect, it } from "vitest";
import { parseLesson } from "../src/lessons.js";
import { root } from "./helpers/tree.js";

const Ajv = AjvModule.default;
const addFormats = addFormatsModule.default;
const compile = (file: string) => {
  const ajv = new Ajv({ allErrors: true, strict: true, strictRequired: false });
  addFormats(ajv);
  return ajv.compile(JSON.parse(readFileSync(join(root, "schema", file), "utf8")));
};
const v01 = compile("lesson-0.1.schema.json");
const v02 = compile("lesson-0.2.schema.json");
const schema02 = JSON.parse(readFileSync(join(root, "schema/lesson-0.2.schema.json"), "utf8"));

const V01 = {
  id: "no-focused-tests",
  statement: "A test file never commits a focused test.",
  evidence: [{ kind: "commit", ref: "852138aa046cfddadca6b256f6c877f4ee51ac83" }],
  check: { kind: "forbid", paths: ["test/**/*.test.ts"], pattern: "\\.only\\(", match: "regex" },
};
const GOOD = { format: "darz-lesson-0.2", ...V01, owner: "@alice", kind: "model_behaviour" };

const parse = (v: unknown) => parseLesson(JSON.stringify(v), "no-focused-tests.json");
const valid = (v: unknown) => "lesson" in parse(v);

function without(key: string): Record<string, unknown> {
  const copy: Record<string, unknown> = structuredClone(GOOD);
  delete copy[key];
  return copy;
}

describe("lesson format 0.2: what is accepted", () => {
  it("a complete 0.2 lesson validates in the 0.2 schema and in parseLesson, returned as written", () => {
    expect(v02(GOOD)).toBe(true);
    expect(parse(GOOD)).toEqual({ lesson: GOOD });
  });

  it("both kinds validate", () => {
    for (const kind of ["model_behaviour", "codebase_invariant"]) {
      expect(v02({ ...GOOD, kind }), kind).toBe(true);
      expect(valid({ ...GOOD, kind }), kind).toBe(true);
    }
  });

  it("an owner may be a user or a team, as in CODEOWNERS", () => {
    for (const owner of ["@alice", "@a-b-c", "@BargLabs/platform", "@org/team_name.v2", `@${"a".repeat(39)}`]) {
      expect(v02({ ...GOOD, owner }), owner).toBe(true);
      expect(valid({ ...GOOD, owner }), owner).toBe(true);
    }
  });

  it("a retired 0.2 lesson validates", () => {
    const v = { ...GOOD, retired: { on: "2026-11-25", reason: "Replayed after the model upgrade; the mistake did not return." } };
    expect(v02(v)).toBe(true);
    expect(valid(v)).toBe(true);
  });

  it("a format 0.1 lesson stays valid: in the 0.1 schema and in parseLesson", () => {
    expect(v01(V01)).toBe(true);
    expect(parse(V01)).toEqual({ lesson: V01 });
  });

  it("each schema keeps to its own format: 0.1 refuses a 0.2 lesson, and 0.2 refuses a 0.1 lesson", () => {
    expect(v01(GOOD)).toBe(false);
    expect(v02(V01)).toBe(false);
  });
});

describe("lesson format 0.2: the validator can say no", () => {
  const rejected: Array<[string, unknown]> = [
    ["no owner", without("owner")],
    ["no kind", without("kind")],
    ["an unknown kind", { ...GOOD, kind: "process" }],
    ["an owner without @", { ...GOOD, owner: "alice" }],
    ["an owner that is an email", { ...GOOD, owner: "alice@example.com" }],
    ["a bot owner", { ...GOOD, owner: "@coder-agent[bot]" }],
    ["an owner starting with a hyphen", { ...GOOD, owner: "@-alice" }],
    ["an owner over 39 characters", { ...GOOD, owner: `@${"a".repeat(40)}` }],
    ["two owners", { ...GOOD, owner: "@alice @bob" }],
    ["an empty team", { ...GOOD, owner: "@org/" }],
    ["an unknown format", { ...GOOD, format: "darz-lesson-0.3" }],
    ["an unknown key", { ...GOOD, severity: "high" }],
  ];
  for (const [name, v] of rejected) {
    it(`rejects ${name}, in the 0.2 schema and in parseLesson`, () => {
      expect(v02(v), "schema").toBe(false);
      expect(valid(v), "parseLesson").toBe(false);
    });
  }

  it("rejects owner or kind on a lesson that does not say it is format 0.2, in both", () => {
    for (const v of [{ ...V01, owner: "@alice" }, { ...V01, kind: "model_behaviour" }, { ...V01, owner: "@alice", kind: "model_behaviour" }]) {
      expect(v01(v)).toBe(false);
      expect(v02(v)).toBe(false);
      expect(valid(v)).toBe(false);
    }
  });

  it("names the problem with an unknown format", () => {
    const got = parse({ ...GOOD, format: "darz-lesson-0.3" });
    expect("problem" in got && got.problem).toMatch(/format/);
  });

  it("an older login with a double or trailing hyphen is still a valid owner, as in CODEOWNERS", () => {
    for (const owner of ["@john--doe", "@foo-", "@foo-/team"]) {
      expect(v02({ ...GOOD, owner }), owner).toBe(true);
      expect(valid({ ...GOOD, owner }), owner).toBe(true);
    }
  });

  it("the owner pattern has no lookaround, so RE2-based validators can compile the schema", () => {
    expect(schema02.properties.owner.pattern).not.toMatch(/\(\?[=!<]/);
  });

  it("the 0.2 schema is for lesson format 0.2 and allows no other keys", () => {
    expect(schema02.$id).toMatch(/lesson-0\.2\.schema\.json$/);
    expect(schema02.additionalProperties).toBe(false);
    expect(schema02.required).toEqual(expect.arrayContaining(["format", "owner", "kind"]));
  });
});
