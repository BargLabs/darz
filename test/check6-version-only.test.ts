// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// Check 6: a package.json change that only bumps the top-level `version` is
// not a gate change, even when the file holds test settings. A release pull
// request that bumps the version leaves the tests as they were.

import { describe, expect, it } from "vitest";
import { type Assessment, type AssessOptions, assess } from "../src/assess.js";
import type { CheckRow } from "../src/checks/types.js";
import type { FakeResponse } from "./helpers/fake-fetch.js";
import { MAX_MERGE_CANDIDATE_READS } from "../src/gates.js";
import { type Fixture, REPO, SERVER_ERROR, fileBody, fixtureFetch, goodFixture, mergeSha, ok, tree } from "./fixtures/github.js";

const R = `/repos/${REPO}`;
const PARENT = "2222222222222222222222222222222222222222";
const pkg = (version: string, extra: Record<string, unknown> = {}) =>
  `${JSON.stringify({ name: "sdk", version, scripts: { test: "vitest run" }, ...extra }, null, 2)}\n`;
const VERSION_PATCH = [
  "@@ -1,6 +1,6 @@",
  " {",
  '   "name": "sdk",',
  '-  "version": "1.2.3",',
  '+  "version": "1.2.4",',
  '   "scripts": {',
  '     "test": "vitest run"',
].join("\n");
const VERSION_AND_SCRIPT_PATCH = [
  "@@ -1,6 +1,6 @@",
  '-  "version": "1.2.3",',
  '+  "version": "1.2.4",',
  '   "scripts": {',
  '-    "test": "vitest run"',
  '+    "test": "vitest run --passWithNoTests"',
].join("\n");
const VERSION_ONLY_LINE = /1 agent change to a package\.json changed only the top-level version, so it is not counted as a gate change; test settings unchanged\./;

async function run(fx: Fixture, extra: Partial<AssessOptions> = {}): Promise<{ a: Assessment; urls: string[] }> {
  const f = fixtureFetch(fx);
  const a = await assess({
    repo: REPO,
    fetch: f.fetch,
    agents: ["coder-agent"],
    now: () => new Date("2026-11-23T12:00:00Z"),
    ...extra,
  });
  return { a, urls: f.calls.map((c) => c.url.replace("https://api.github.com", "")) };
}

function row(a: Assessment): CheckRow {
  const r = a.checks.find((c) => c.id === "agent_merges_touching_gates");
  if (!r) throw new Error("no row 6");
  return r;
}

type Pr = { number: number; gateFilesChanged: string[] | null; candidatesUnknown: string[]; candidatesVersionOnly: string[] };
const prs = (r: CheckRow) => r.details?.pullRequests as Pr[];
const atRef = (path: string, ref: string) => `${R}/contents/${path}?ref=${ref}`;
const commitRead = `${R}/git/commits/${mergeSha(7)}`;

/** The agent's one merged pull request modified package.json, with this patch. */
function fixture(patch: string | undefined, atMerge: string, atParent: string | FakeResponse): Fixture {
  const fx = goodFixture();
  fx.tree = tree([".github/CODEOWNERS", ".github/workflows/ci.yml", "src/index.ts", "package.json"]);
  fx.blobs = { "package.json": atMerge };
  const entry: Record<string, string> = { filename: "package.json", status: "modified" };
  if (patch !== undefined) entry.patch = patch;
  fx.pulls = [{ number: 7, author: "coder-agent", filesResponse: ok([entry]), reviews: [{ user: "alice", state: "APPROVED" }] }];
  fx.extra[atRef("package.json", mergeSha(7))] = ok(fileBody("package.json", atMerge));
  fx.extra[commitRead] = ok({ sha: mergeSha(7), parents: [{ sha: PARENT }] });
  fx.extra[atRef("package.json", PARENT)] = typeof atParent === "string" ? ok(fileBody("package.json", atParent)) : atParent;
  return fx;
}

describe("check 6: a version-only package.json bump is not a gate change", () => {
  it("does not count a change to the version alone, lists it, and says why", async () => {
    const { a, urls } = await run(fixture(VERSION_PATCH, pkg("1.2.4"), pkg("1.2.3")));
    const r = row(a);
    expect(r.status).toBe("context");
    expect(prs(r)[0]?.gateFilesChanged).toEqual([]);
    expect(prs(r)[0]?.candidatesUnknown).toEqual([]);
    expect(prs(r)[0]?.candidatesVersionOnly).toEqual(["package.json"]);
    expect(r.details).toMatchObject({ agentMerges: 1, agentMergesTouchingGates: 0 });
    expect(r.context.join(" ")).toMatch(VERSION_ONLY_LINE);
    expect(r.read).toEqual(expect.arrayContaining([`GET ${commitRead}`, `GET ${atRef("package.json", PARENT)}`]));
    expect(urls).toContain(atRef("package.json", PARENT));
  });

  it("counts a change that also touches a test script, with no read before the merge", async () => {
    const { a, urls } = await run(
      fixture(VERSION_AND_SCRIPT_PATCH, pkg("1.2.4", { scripts: { test: "vitest run --passWithNoTests" } }), pkg("1.2.3")),
    );
    const r = row(a);
    expect(prs(r)[0]?.gateFilesChanged).toEqual(["package.json"]);
    expect(prs(r)[0]?.candidatesVersionOnly).toEqual([]);
    expect(r.context.join(" ")).not.toMatch(VERSION_ONLY_LINE);
    expect(urls).not.toContain(atRef("package.json", PARENT));
  });

  it("counts a change to a nested version, which the patch alone cannot tell from the top-level one", async () => {
    // Same top-level version; jest's own `version` key changed.
    const { a } = await run(
      fixture(VERSION_PATCH, pkg("1.2.3", { jest: { version: "1.2.4" } }), pkg("1.2.3", { jest: { version: "1.2.3" } })),
    );
    const r = row(a);
    expect(prs(r)[0]?.gateFilesChanged).toEqual(["package.json"]);
    expect(prs(r)[0]?.candidatesVersionOnly).toEqual([]);
  });

  it("counts the change when the file before the merge cannot be read", async () => {
    const { a } = await run(fixture(VERSION_PATCH, pkg("1.2.4"), SERVER_ERROR));
    const r = row(a);
    expect(r.status).toBe("context");
    expect(prs(r)[0]?.gateFilesChanged).toEqual(["package.json"]);
    expect(prs(r)[0]?.candidatesVersionOnly).toEqual([]);
  });

  it("counts the change, with no read before the merge, when GitHub gives no patch", async () => {
    const { a, urls } = await run(fixture(undefined, pkg("1.2.4"), pkg("1.2.3")));
    const r = row(a);
    expect(prs(r)[0]?.gateFilesChanged).toEqual(["package.json"]);
    expect(urls).not.toContain(atRef("package.json", PARENT));
    expect(urls).not.toContain(commitRead);
  });

  it("does not exempt a version bump in a package.json that a gate pattern covers", async () => {
    const { a, urls } = await run(fixture(VERSION_PATCH, pkg("1.2.4"), pkg("1.2.3")), { gates: ["package.json"] });
    const r = row(a);
    expect(prs(r)[0]?.gateFilesChanged).toEqual(["package.json"]);
    expect(urls).not.toContain(atRef("package.json", PARENT));
  });

  it("counts the read before the merge, and the merge commit read, against the cap", async () => {
    // Each bump costs two reads, plus one for the merge commit: one bump too
    // many for the cap makes the pull request over the cap, with nothing read.
    const n = MAX_MERGE_CANDIDATE_READS / 2;
    const paths = Array.from({ length: n }, (_, i) => `p${i}/package.json`);
    const fx = goodFixture();
    fx.pulls = [
      {
        number: 7,
        author: "coder-agent",
        filesResponse: ok(paths.map((filename) => ({ filename, status: "modified", patch: VERSION_PATCH }))),
        reviews: [],
      },
    ];
    const { a, urls } = await run(fx);
    const r = row(a);
    expect(r.status).toBe("unverifiable");
    expect(r.reasons.map((x) => x.code)).toEqual(["gate_candidates_at_merge_over_cap"]);
    expect(urls.filter((u) => u.includes("/contents/p"))).toEqual([]);
  });
});
