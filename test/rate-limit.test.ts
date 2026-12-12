// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// GitHub refuses reads for rate limiting even when GET /rate_limit reports
// requests remaining (found in a scan of public repositories), so Darz says so
// itself:
// - a refused repository read makes every check unverifiable with the reason
//   rate_limited, not repository_unreadable, and the run exits 2, not 3;
//   stderr says when to retry, from the response's own headers;
// - a read refused mid-run is named, as a rate_limited reason, by every check
//   whose inputs include it, beside the reason the check gives today;
// - stderr gives the count of refused reads;
// - a refused git/blobs read never turns check 1 into a pass.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type Assessment, assess } from "../src/assess.js";
import type { CheckRow } from "../src/checks/types.js";
import { main } from "../src/cli.js";
import { buildRecord } from "../src/record.js";
import type { FakeResponse } from "./helpers/fake-fetch.js";
import { recordErrors } from "./helpers/schemas.js";
import {
  type Fixture,
  GOOD_TREE,
  REPO,
  blobSha,
  fileBody,
  fixtureFetch,
  goodFixture,
  ok,
  tree,
} from "./fixtures/github.js";

const RESET = "1796000000";
const RATE_LIMITED_403: FakeResponse = {
  status: 403,
  body: { message: "API rate limit exceeded" },
  headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": RESET },
};
const RATE_LIMITED_429: FakeResponse = { status: 429, body: { message: "Too Many Requests" }, headers: { "retry-after": "60" } };
const PLAIN_403: FakeResponse = { status: 403, body: { message: "Must have admin rights to Repository." } };

const R = `/repos/${REPO}`;
const REPO_READ = `GET ${R}`;

async function run(fx: Fixture): Promise<Assessment> {
  return assess({ repo: REPO, fetch: fixtureFetch(fx).fetch, agents: ["coder-agent"], now: () => new Date("2026-12-12T12:00:00Z") });
}

async function cli(fx: Fixture) {
  const out = mkdtempSync(join(tmpdir(), "darz-test-"));
  let stdout = "";
  let stderr = "";
  const code = await main(["--out", out, REPO, "--agent", "coder-agent"], {
    env: { GITHUB_TOKEN: "t0k3n" },
    fetch: fixtureFetch(fx).fetch,
    stdout: (s) => {
      stdout += s;
    },
    stderr: (s) => {
      stderr += s;
    },
    now: () => new Date("2026-12-12T12:00:00Z"),
  });
  return { code, stdout, stderr };
}

function row(a: Assessment, id: string): CheckRow {
  const r = a.checks.find((c) => c.id === id);
  if (!r) throw new Error(`no row ${id}`);
  return r;
}
const codes = (r: CheckRow) => r.reasons.map((x) => x.code);
const subjectsOf = (r: CheckRow, code: string) => r.reasons.find((x) => x.code === code)?.subjects ?? [];

function record(a: Assessment) {
  return buildRecord(a, { agents: ["coder-agent"], agentApps: [], gates: [], merges: 50 });
}

describe("the repository read refused for rate limiting", () => {
  it("a 403 with x-ratelimit-remaining: 0: every check is unverifiable with rate_limited, and the run exits 2", async () => {
    const fx = goodFixture();
    fx.repo = RATE_LIMITED_403;
    const a = await run(fx);
    expect(a.checks).toHaveLength(7);
    for (const c of a.checks) {
      expect(c.status).toBe("unverifiable");
      expect(codes(c)).toEqual(["rate_limited"]);
      expect(subjectsOf(c, "rate_limited")).toEqual([REPO_READ]);
    }
    const rec = record(a);
    expect(rec.exitCode).toBe(2);
    expect(recordErrors(rec)).toEqual([]);
  });

  it("a 429: the same, and exit 2", async () => {
    const fx = goodFixture();
    fx.repo = RATE_LIMITED_429;
    const a = await run(fx);
    for (const c of a.checks) expect(codes(c)).toEqual(["rate_limited"]);
    expect(record(a).exitCode).toBe(2);
  });

  it("stderr names when to retry from x-ratelimit-reset, and counts the refused read", async () => {
    const fx = goodFixture();
    fx.repo = RATE_LIMITED_403;
    const r = await cli(fx);
    expect(r.code).toBe(2);
    const when = new Date(Number(RESET) * 1000).toISOString();
    expect(r.stderr).toContain(`x-ratelimit-reset: ${RESET}, ${when}`);
    expect(r.stderr).toContain("darz: GitHub refused 1 read for rate limiting");
    expect(r.stdout).toContain("exit 2:");
  });

  it("stderr names when to retry from retry-after", async () => {
    const fx = goodFixture();
    fx.repo = RATE_LIMITED_429;
    const r = await cli(fx);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("retry-after: 60");
  });

  it("a 403 without the throttle headers is still repository_unreadable, exit 3, and no rate-limit line", async () => {
    const fx = goodFixture();
    fx.repo = PLAIN_403;
    const a = await run(fx);
    for (const c of a.checks) expect(codes(c)).toEqual(["repository_unreadable"]);
    expect(record(a).exitCode).toBe(3);
    const r = await cli(fx);
    expect(r.code).toBe(3);
    expect(r.stderr).not.toContain("rate limit");
  });
});

/** Every check passes but for the reads refused here. */
function midRun(): Fixture {
  const fx = goodFixture();
  fx.tree = tree([...GOOD_TREE, "package.json"]);
  fx.blobs = { "package.json": RATE_LIMITED_403, ".github/workflows/ci.yml": RATE_LIMITED_403 };
  const seven = fx.pulls.find((p) => p.number === 7);
  if (seven) seven.filesResponse = RATE_LIMITED_403;
  return fx;
}

describe("reads refused for rate limiting mid-run", () => {
  const pkgBlob = `GET ${R}/git/blobs/${blobSha("package.json")}`;
  const ciBlob = `GET ${R}/git/blobs/${blobSha(".github/workflows/ci.yml")}`;
  const files7 = `GET ${R}/pulls/7/files?per_page=100`;

  it("check 6 keeps pull_request_files_unreadable and adds rate_limited naming the refused file list", async () => {
    const r = row(await run(midRun()), "agent_merges_touching_gates");
    expect(r.status).toBe("unverifiable");
    expect(codes(r)).toContain("pull_request_files_unreadable");
    expect(subjectsOf(r, "rate_limited")).toEqual([files7]);
  });

  it("check 1 names both refused blob reads in rate_limited, beside gate_candidate_unreadable", async () => {
    const r = row(await run(midRun()), "gate_files_owned");
    expect(r.status).toBe("unverifiable");
    expect(codes(r)).toContain("gate_candidate_unreadable");
    expect([...subjectsOf(r, "rate_limited")].sort()).toEqual([ciBlob, pkgBlob].sort());
  });

  it("no check names a refused read it did not use, and the record stays valid", async () => {
    const a = await run(midRun());
    for (const id of ["human_review_required", "agents_cannot_bypass", "required_checks_fail_closed"]) {
      expect(codes(row(a, id))).not.toContain("rate_limited");
    }
    expect(recordErrors(record(a))).toEqual([]);
  });

  it("a pass row cannot carry a reason, so a refused read it used is named in its context", async () => {
    const fx = goodFixture();
    fx.blobs = { ".github/workflows/ci.yml": RATE_LIMITED_403 };
    const a = await run(fx);
    const r = row(a, "gate_files_owned");
    expect(r.status).toBe("pass");
    expect(r.reasons).toEqual([]);
    expect(r.context.some((c) => c.includes("rate limiting") && c.includes(ciBlob))).toBe(true);
    expect(recordErrors(record(a))).toEqual([]);
  });

  it("stderr gives the count of refused reads, and the exit code is the checks' own", async () => {
    const r = await cli(midRun());
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("darz: GitHub refused 3 reads for rate limiting");
  });
});

describe("a git/blobs read refused for rate limiting never turns check 1 into a pass (A.4)", () => {
  /** CODEOWNERS that owns the gate files of GOOD_TREE but not package.json. */
  function withUnownedPackageJson(pkg: FakeResponse | string): Fixture {
    const fx = goodFixture();
    const text = "/.github/ @alice\n/vitest.config.ts @alice\n";
    fx.codeowners = { ".github/CODEOWNERS": ok(fileBody(".github/CODEOWNERS", text)) };
    fx.tree = tree([...GOOD_TREE, "package.json"]);
    fx.blobs = { "package.json": pkg };
    return fx;
  }

  it("read, package.json holds test settings and has no owner: check 1 fails", async () => {
    const r = row(await run(withUnownedPackageJson(JSON.stringify({ scripts: { test: "vitest" } }))), "gate_files_owned");
    expect(r.status).toBe("fail");
    expect(subjectsOf(r, "gate_files_unowned")).toEqual(["package.json"]);
  });

  it("refused for rate limiting: check 1 is unverifiable, not pass", async () => {
    const r = row(await run(withUnownedPackageJson(RATE_LIMITED_403)), "gate_files_owned");
    expect(r.status).toBe("unverifiable");
    expect(codes(r)).toEqual(expect.arrayContaining(["gate_candidate_unreadable", "rate_limited"]));
  });
});
