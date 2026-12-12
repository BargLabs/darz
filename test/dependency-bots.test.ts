// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// Dependency-update bots are not coding agents. Counted as agents from merge
// authors, they made up a large share of check 6's agent merges in a scan of
// public repositories. As for github-actions[bot]:
// - a login on DEPENDENCY_BOT_LOGINS is not detected from merge authors;
// - its merges are not counted in check 6 unless it is declared, and a
//   context line and details.dependencyBotMergesNotCounted say how many;
// - declared (a flag or .github/darz.json), it always counts;
// - detection from collaborators, ruleset bypass actors and CODEOWNERS is
//   unchanged, so check 4 still sees one that can bypass a rule.

import { describe, expect, it } from "vitest";
import { type Assessment, type AssessOptions, assess } from "../src/assess.js";
import type { CheckRow } from "../src/checks/types.js";
import { DEPENDENCY_BOT_LOGINS } from "../src/identities.js";
import { type Fixture, REPO, collaborator, fixtureFetch, goodFixture, ok } from "./fixtures/github.js";

async function run(fx: Fixture, extra: Partial<AssessOptions> = {}): Promise<Assessment> {
  return assess({ repo: REPO, fetch: fixtureFetch(fx).fetch, agents: ["coder-agent"], now: () => new Date("2026-12-12T12:00:00Z"), ...extra });
}
function row(a: Assessment, id: string): CheckRow {
  const r = a.checks.find((c) => c.id === id);
  if (!r) throw new Error(`no row ${id}`);
  return r;
}
const authors = (r: CheckRow) => ((r.details?.pullRequests ?? []) as Array<{ author: string }>).map((p) => p.author);

/** The good fixture, with one merge each by dependabot[bot] and renovate[bot] that touches a workflow. */
function withDependencyBotMerges(): Fixture {
  const fx = goodFixture();
  fx.pulls.push(
    { number: 8, author: "dependabot[bot]", files: [[".github/workflows/ci.yml", "package-lock.json"]], reviews: [] },
    { number: 9, author: "renovate[bot]", files: [[".github/workflows/ci.yml"]], reviews: [] },
  );
  fx.apps = { dependabot: ok({ id: 29110, slug: "dependabot" }), renovate: ok({ id: 2740, slug: "renovate" }) };
  return fx;
}

describe("dependency-update bots in check 6", () => {
  it("one exported list names dependabot[bot], renovate[bot] and pre-commit-ci[bot]", () => {
    expect([...DEPENDENCY_BOT_LOGINS]).toEqual(["dependabot[bot]", "renovate[bot]", "pre-commit-ci[bot]"]);
  });

  it("are not detected from merge authors", async () => {
    const a = await run(withDependencyBotMerges());
    expect(a.identities.map((i) => i.login ?? i.slug)).toEqual(["coder-agent"]);
  });

  it("their merges that touch gate files are not counted, and a context line and a details field give their number", async () => {
    const r = row(await run(withDependencyBotMerges()), "agent_merges_touching_gates");
    expect(authors(r)).toEqual(["coder-agent"]);
    expect(r.details?.agentMerges).toBe(1);
    expect(r.details?.agentMergesTouchingGates).toBe(1);
    expect(r.details?.dependencyBotMergesNotCounted).toBe(2);
    expect(r.context).toContain(
      "2 merged pull requests by dependency-update bots (dependabot[bot], renovate[bot]) are not counted: they update dependencies, they are not coding agents. Declare one with --agent-app or in .github/darz.json to count it.",
    );
  });

  it("with none of their merges, the details field is 0 and there is no such line", async () => {
    const r = row(await run(goodFixture()), "agent_merges_touching_gates");
    expect(r.details?.dependencyBotMergesNotCounted).toBe(0);
    expect(r.context.some((c) => c.includes("dependency-update bots"))).toBe(false);
  });

  it("declared with --agent-app dependabot, dependabot's merges are counted; renovate's still are not", async () => {
    const a = await run(withDependencyBotMerges(), { agentApps: ["dependabot"] });
    expect(a.identities.map((i) => i.login ?? i.slug)).toContain("dependabot");
    const r = row(a, "agent_merges_touching_gates");
    expect(authors(r)).toEqual(expect.arrayContaining(["coder-agent", "dependabot[bot]"]));
    expect(authors(r)).not.toContain("renovate[bot]");
    expect(r.details?.agentMergesTouchingGates).toBe(2);
    expect(r.details?.dependencyBotMergesNotCounted).toBe(1);
    expect(r.context).toContain(
      "1 merged pull request by dependency-update bots (renovate[bot]) is not counted: they update dependencies, they are not coding agents. Declare one with --agent-app or in .github/darz.json to count it.",
    );
  });

  it("declared in .github/darz.json, renovate's merges are counted", async () => {
    const fx = withDependencyBotMerges();
    const text = JSON.stringify({ agentApps: ["renovate"] });
    fx.config = ok({ type: "file", path: ".github/darz.json", encoding: "base64", content: Buffer.from(text).toString("base64") });
    const r = row(await run(fx), "agent_merges_touching_gates");
    expect(authors(r)).toContain("renovate[bot]");
    expect(r.details?.dependencyBotMergesNotCounted).toBe(1);
  });

  it("listed as a collaborator, a dependency bot is still detected, and check 4 still sees it", async () => {
    const fx = withDependencyBotMerges();
    fx.collaborators = [[collaborator("alice", "admin"), collaborator("coder-agent", "write"), collaborator("dependabot[bot]", "admin", "Bot")]];
    const a = await run(fx);
    const bot = a.identities.find((i) => i.slug === "dependabot");
    expect(bot?.source).toBe("detected");
    expect(bot?.foundIn).toEqual(["collaborators"]);
    const r4 = row(a, "agents_cannot_bypass");
    expect(r4.status).toBe("fail");
    expect(r4.reasons.find((x) => x.code === "agent_is_admin")?.subjects).toEqual(["dependabot[bot]"]);
    // Detected, not declared: its merges are still not counted in check 6.
    const r6 = row(a, "agent_merges_touching_gates");
    expect(authors(r6)).not.toContain("dependabot[bot]");
    expect(r6.details?.dependencyBotMergesNotCounted).toBe(2);
  });
});
