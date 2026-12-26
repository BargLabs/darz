// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

import { describe, expect, it } from "vitest";
import { type Assessment, assess } from "../src/assess.js";
import type { CheckRow } from "../src/checks/types.js";
import { APPROVALS_GATE_PATTERNS, DEFAULT_GATE_PATTERNS, approvalsPolicy, gateSet, isGatePath, probePaths } from "../src/gates.js";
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

const NESTED_PROBES = ["darz-probe-new-dir/.claude/approvals.yaml", "darz-probe-new-dir/.claude/approvals.yml"];
const OWNED = "/.github/ @alice\n/vitest.config.ts @alice\n";

describe("Claude Approvals files are gate files", () => {
  const set = gateSet([], ".github/CODEOWNERS", [], "present");

  it("the default patterns name the policy, classifier and review-instruction files", () => {
    for (const p of ["**/.claude/approvals.yml", "**/.claude/approvals.yaml", "REVIEW.md"]) expect(DEFAULT_GATE_PATTERNS).toContain(p);
    expect(APPROVALS_GATE_PATTERNS).toEqual(["**/.claude/classifiers/**"]);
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

  const approvalsProbes = (state: "present" | "absent" | "unknown", paths: string[] | null) =>
    probePaths(gateSet([], ".github/CODEOWNERS", [], state), ".github/CODEOWNERS", paths).filter(
      (p) => p.includes(".claude") || p.endsWith("REVIEW.md"),
    );

  it("probes a new policy file and an absent root REVIEW.md only when a policy file is known to exist", () => {
    const root = ".claude/approvals.yml";
    expect(approvalsProbes("present", [...GOOD_TREE, root])).toEqual(["REVIEW.md", ...NESTED_PROBES]);
    expect(approvalsProbes("present", [...GOOD_TREE, root, "REVIEW.md"])).toEqual(NESTED_PROBES);
    expect(approvalsProbes("absent", GOOD_TREE)).toEqual([]);
    expect(approvalsProbes("unknown", null)).toEqual([]);
  });

  it("probes a root policy file that would take effect: Approvals reads .yaml only where .yml is absent", () => {
    const rootProbes = (path: string) => approvalsProbes("present", [...GOOD_TREE, path]).filter((p) => p.startsWith(".claude/"));
    expect(rootProbes("services/.claude/approvals.yml")).toEqual([".claude/approvals.yaml", ".claude/approvals.yml"]);
    expect(rootProbes(".claude/approvals.yaml")).toEqual([".claude/approvals.yml"]);
    expect(rootProbes(".claude/approvals.yml")).toEqual([]);
  });

  it("with no policy file, classifiers are not gate files; REVIEW.md and a policy file still are", () => {
    const none = gateSet([], ".github/CODEOWNERS", [], "absent");
    expect(isGatePath(none, "REVIEW.md")).toBe(true);
    expect(isGatePath(none, ".claude/classifiers/change-risk.md")).toBe(false);
    expect(isGatePath(none, "services/billing/.claude/approvals.yaml")).toBe(true);
  });

  it("when the tree is not known they still count, and so does a pattern the user gave", () => {
    const classifier = ".claude/classifiers/change-risk.md";
    expect(isGatePath(gateSet([], null), classifier)).toBe(true);
    expect(isGatePath(gateSet([".claude/**"], null, [], "absent"), classifier)).toBe(true);
  });

  it("a policy file at any depth, with either extension, counts; an incomplete tree without one is unknown", () => {
    for (const p of [".claude/approvals.yml", ".claude/approvals.yaml", "a/b/.claude/approvals.yml", "a/.claude/approvals.yaml"]) {
      expect(approvalsPolicy(["README.md", p], true), p).toBe("present");
      expect(approvalsPolicy(["README.md", p], false), p).toBe("present");
    }
    const others = ["REVIEW.md", ".claude/classifiers/x.md", ".claude/settings.json", "approvals.yml"];
    expect(approvalsPolicy(others, true)).toBe("absent");
    expect(approvalsPolicy(others, false)).toBe("unknown");
    expect(approvalsPolicy(null, false)).toBe("unknown");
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

  const withFiles = (files: string[], codeowners: string) => {
    const fx = goodFixture();
    fx.tree = tree([...GOOD_TREE, ...files]);
    fx.codeowners = { ".github/CODEOWNERS": ok(fileBody(".github/CODEOWNERS", codeowners)) };
    return fx;
  };
  const unownedProbes = (r: CheckRow) => r.reasons.find((x) => x.code === "new_gate_paths_unowned")?.subjects;

  it("no policy file: an unowned classifier does not fail the row", async () => {
    const r = row(await run(withFiles([".claude/classifiers/change-risk.md"], OWNED)), "gate_files_owned");
    expect(r.status).toBe("pass");
    expect(r.details?.gateFiles).not.toContain(".claude/classifiers/change-risk.md");
  });

  // An organization policy, in another repository, can let Claude approve here on Code Review's answer.
  it("no policy file: an unowned REVIEW.md still fails the row, since an organization policy may apply", async () => {
    const r = row(await run(withFiles(["REVIEW.md", ".claude/classifiers/change-risk.md"], OWNED)), "gate_files_owned");
    expect(r.status).toBe("fail");
    expect(r.reasons).toHaveLength(1);
    expect(r.reasons[0]?.code).toBe("gate_files_unowned");
    expect(r.reasons[0]?.subjects).toEqual(["REVIEW.md"]);
  });

  it.each([
    ["only a nested policy file", "services/.claude/approvals.yml", "", [".claude/approvals.yaml", ".claude/approvals.yml"]],
    ["the root .yaml, owned by exact path", ".claude/approvals.yaml", "/.claude/approvals.yaml @alice\n", [".claude/approvals.yml"]],
    ["the root .yml, owned by exact path", ".claude/approvals.yml", "/.claude/approvals.yml @alice\n", undefined],
  ])("%s: a new root policy file that would take effect needs an owner", async (_label, file, owns, expected) => {
    const r = row(await run(withFiles([file], `${OWNED}/*/.claude/ @alice\n/REVIEW.md @alice\n${owns}`)), "gate_files_owned");
    expect(unownedProbes(r)).toEqual(expected);
    expect(r.status).toBe(expected ? "fail" : "pass");
  });

  it("a policy file: the same two files fail the row", async () => {
    const files = [".claude/approvals.yml", "REVIEW.md", ".claude/classifiers/change-risk.md"];
    const r = row(await run(withFiles(files, `${OWNED}/.claude/approvals.yml @alice\n`)), "gate_files_owned");
    expect(r.reasons.find((x) => x.code === "gate_files_unowned")?.subjects).toEqual([".claude/classifiers/change-risk.md", "REVIEW.md"]);
  });

  it("a CODEOWNERS that owns only the root policy file: a new nested one and a new REVIEW.md have no owner", async () => {
    const r = row(await run(withFiles([".claude/approvals.yml"], `${OWNED}/.claude/approvals.yml @alice\n`)), "gate_files_owned");
    expect(r.status).toBe("fail");
    expect(unownedProbes(r)).toEqual(["REVIEW.md", ...NESTED_PROBES]);
  });

  it("one extension owned at any depth leaves the other unowned", async () => {
    const r = row(await run(withFiles([".claude/approvals.yml"], `${OWNED}approvals.yml @alice\n/REVIEW.md @alice\n`)), "gate_files_owned");
    expect(unownedProbes(r)).toEqual(["darz-probe-new-dir/.claude/approvals.yaml"]);
  });

  it("check 3: an agent that would own a new nested policy file fails", async () => {
    const r = row(await run(withFiles([".claude/approvals.yml"], `${OWNED}.claude/ @coder-agent\n/REVIEW.md @alice\n`)), "writer_not_approver");
    expect(r.status).toBe("fail");
    expect(JSON.stringify(r.reasons)).toContain("darz-probe-new-dir/.claude/approvals.yml");
  });

  it.each([
    ["a policy file", [".claude/approvals.yml"], [".claude/classifiers/x.md", "REVIEW.md"]],
    ["no policy file", [], ["REVIEW.md"]],
  ])("check 6, %s: an agent's merged change to REVIEW.md counts, one to a classifier only with a policy file", async (_label, files, changed) => {
    const fx = withFiles(["REVIEW.md", ".claude/classifiers/x.md", ...files], "* @alice\n");
    fx.pulls = [{ number: 5, author: "coder-agent", files: [["REVIEW.md", ".claude/classifiers/x.md"]], reviews: [] }];
    const prs = row(await run(fx), "agent_merges_touching_gates").details?.pullRequests as Array<{ gateFilesChanged: string[] }>;
    expect(prs.map((p) => [...p.gateFilesChanged].sort())).toEqual([changed]);
  });

  it("check 6, a truncated tree with no policy file in it: the change to a classifier still counts", async () => {
    const fx = withFiles([], "* @alice\n");
    fx.tree = tree([...GOOD_TREE, ".claude/classifiers/x.md"], true);
    fx.pulls = [{ number: 5, author: "coder-agent", files: [[".claude/classifiers/x.md"]], reviews: [] }];
    const prs = row(await run(fx), "agent_merges_touching_gates").details?.pullRequests as Array<{ gateFilesChanged: string[] }>;
    expect(prs.map((p) => p.gateFilesChanged)).toEqual([[".claude/classifiers/x.md"]]);
  });

  it("a truncated tree with no policy file in it adds no Approvals probe", async () => {
    const fx = withFiles([], OWNED);
    fx.tree = tree(GOOD_TREE, true);
    const r = row(await run(fx), "gate_files_owned");
    expect(r.status).toBe("unverifiable");
    expect(JSON.stringify(r.details?.probedPaths)).not.toContain(".claude");
  });

  it("the good fixture, which has none of them, still passes", async () => {
    expect(row(await run(goodFixture()), "gate_files_owned").status).toBe("pass");
  });
});
