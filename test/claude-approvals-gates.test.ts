// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

import { describe, expect, it } from "vitest";
import { type Assessment, assess } from "../src/assess.js";
import type { CheckRow } from "../src/checks/types.js";
import { DEFAULT_GATE_PATTERNS, gateSet, isGatePath, probePaths } from "../src/gates.js";
import { GOOD_TREE, REPO, fileBody, fixtureFetch, goodFixture, ok, tree } from "./fixtures/github.js";

// Claude Approvals (Claude Ship) reads who may approve from these files, so they judge
// an agent's work as much as CODEOWNERS does.
const APPROVALS_FILES = [
  ".claude/approvals.yml",
  "services/billing/.claude/approvals.yaml",
  ".claude/classifiers/change-risk.md",
  "REVIEW.md",
];

function row(a: Assessment, id: string): CheckRow {
  const r = a.checks.find((c) => c.id === id);
  if (!r) throw new Error(`no row ${id}`);
  return r;
}

async function run(fx: ReturnType<typeof goodFixture>): Promise<Assessment> {
  return assess({ repo: REPO, fetch: fixtureFetch(fx).fetch, agents: ["coder-agent"], now: () => new Date("2026-12-09T12:00:00Z") });
}

describe("Claude Approvals files are gate files", () => {
  const set = gateSet([], ".github/CODEOWNERS");

  it("the default patterns name the policy, classifier and review-instruction files", () => {
    for (const p of ["**/.claude/approvals.yml", "**/.claude/approvals.yaml", "**/.claude/classifiers/**", "REVIEW.md"]) {
      expect(DEFAULT_GATE_PATTERNS).toContain(p);
    }
  });

  it("matches a root policy file, one in a subdirectory, either extension, and classifiers", () => {
    for (const p of [...APPROVALS_FILES, "services/billing/.claude/approvals.yml", "a/b/.claude/classifiers/x/y.md"]) {
      expect(isGatePath(set, p), p).toBe(true);
    }
  });

  it("leaves other .claude files and a REVIEW.md outside the root alone", () => {
    for (const p of [".claude/settings.json", ".claude/commands/ship.md", "docs/REVIEW.md", "approvals.yml", "src/.claude-approvals.yml"]) {
      expect(isGatePath(set, p), p).toBe(false);
    }
  });

  it("adds no probe for them, so a repository without Claude Approvals is judged as before", () => {
    const probes = probePaths(set, ".github/CODEOWNERS", GOOD_TREE);
    expect(probes.filter((p) => p.includes(".claude") || p.endsWith("REVIEW.md"))).toEqual([]);
  });
});

describe("check 1 with Claude Approvals files in the tree", () => {
  it("fails gate_files_owned when no code owner covers them", async () => {
    const fx = goodFixture();
    fx.tree = tree([...GOOD_TREE, ...APPROVALS_FILES]);
    fx.codeowners = { ".github/CODEOWNERS": ok(fileBody(".github/CODEOWNERS", "/.github/ @alice\n/vitest.config.ts @alice\n")) };
    const r = row(await run(fx), "gate_files_owned");
    expect(r.status).toBe("fail");
    expect(r.reasons.find((x) => x.code === "gate_files_unowned")?.subjects).toEqual([...APPROVALS_FILES].sort());
  });

  it("passes when a person owns them", async () => {
    const fx = goodFixture();
    fx.tree = tree([...GOOD_TREE, ...APPROVALS_FILES]);
    fx.codeowners = {
      ".github/CODEOWNERS": ok(
        fileBody(".github/CODEOWNERS", "/.github/ @alice\n/vitest.config.ts @alice\n.claude/ @alice\n/REVIEW.md @alice\n"),
      ),
    };
    expect(row(await run(fx), "gate_files_owned").status).toBe("pass");
  });

  it("the good fixture, which has none of them, still passes", async () => {
    expect(row(await run(goodFixture()), "gate_files_owned").status).toBe("pass");
  });
});
