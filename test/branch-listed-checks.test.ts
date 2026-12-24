// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// GET /branches/{branch} lists a classic-protected branch's required checks
// under protection.required_status_checks, readable without administration:
// read. When classic protection itself could not be read, check 5 names them
// in one context line. The line decides nothing: status, reasons, exit code
// and details are the same with and without it.

import { describe, expect, it } from "vitest";
import { type Assessment, assess } from "../src/assess.js";
import type { CheckRow } from "../src/checks/types.js";
import { exitCodeFor } from "../src/exit.js";
import { buildRecord, serializeRecord } from "../src/record.js";
import {
  FORBIDDEN,
  type Fixture,
  GOOD_PR_PARAMS,
  NOT_FOUND,
  OWNER,
  REPO,
  SHA,
  classicProtection,
  fixtureFetch,
  goodFixture,
  ok,
  pullRequestRule,
  statusChecksRule,
} from "./fixtures/github.js";
import type { FakeResponse } from "./helpers/fake-fetch.js";
import { recordErrors } from "./helpers/schemas.js";

const OMIT = Symbol("omit");
const BRANCH_EP = `GET /repos/${REPO}/branches/main`;
const PROTECTION_EP = `GET /repos/${REPO}/branches/main/protection`;
const PREFIX = "Classic branch protection could not be read. GitHub's branch response lists these required checks: ";
const SUFFIX = " They are shown for information and do not decide this row.";
const ANY = "(any source not ruled out)";

const THREE_PINNED = {
  enforcement_level: "non_admins",
  contexts: ["build", "lint", "test"],
  checks: [
    { context: "build", app_id: 15368 },
    { context: "lint", app_id: 15368 },
    { context: "test", app_id: 9426 },
  ],
};

function branchWith(protected_: unknown, protection: unknown): FakeResponse {
  const body: Record<string, unknown> = { name: "main", commit: { sha: SHA }, protected: protected_ };
  if (protection !== OMIT) body.protection = protection;
  return ok(body);
}

/** An App token: no scopes header, no admin, 403 on classic protection, a pull request rule only. */
function appToken(protection: unknown, protected_: unknown = true): Fixture {
  const fx = goodFixture();
  fx.repo = ok({
    full_name: REPO,
    default_branch: "main",
    private: false,
    owner: { login: OWNER, type: "Organization" },
    permissions: { admin: false, maintain: false, push: true, triage: true, pull: true },
  });
  fx.classic = FORBIDDEN;
  fx.branch = branchWith(protected_, protection);
  fx.rules = [[pullRequestRule(GOOD_PR_PARAMS)]];
  return fx;
}

async function run(fx: Fixture): Promise<Assessment> {
  return assess({ repo: REPO, fetch: fixtureFetch(fx).fetch, agents: ["coder-agent"], now: () => new Date("2026-12-24T12:00:00Z") });
}

const check5 = (a: Assessment) => a.checks.find((c) => c.id === "required_checks_fail_closed") as CheckRow;
const listed = (r: CheckRow) => r.context.filter((l) => l.startsWith(PREFIX));
const withoutLine = (r: CheckRow) => {
  const { context: _c, read: _r, ...rest } = r;
  return rest;
};

describe("check 5 names the required checks GitHub's branch response lists", () => {
  for (const [label, classic] of [
    ["403", FORBIDDEN],
    ["404", NOT_FOUND],
  ] as const) {
    it(`protection ${label} with an App token, enabled true, three pinned checks: unverifiable as before, with the line`, async () => {
      const fx = appToken({ enabled: true, required_status_checks: THREE_PINNED });
      fx.classic = classic;
      const a = await run(fx);
      const r = check5(a);
      expect(r.status).toBe("unverifiable");
      expect(r.reasons.map((x) => x.code)).toEqual(["classic_protection_unreadable"]);
      expect(listed(r)).toEqual([`${PREFIX}build (app 15368), lint (app 15368), test (app 9426).${SUFFIX}`]);
      expect(r.read).toContain(BRANCH_EP);
      expect(r.read).toContain(PROTECTION_EP);
    });
  }

  it("the same fixture without required_status_checks: no line, and every other field of the row is equal", async () => {
    const withList = check5(await run(appToken({ enabled: true, required_status_checks: THREE_PINNED })));
    const without = check5(await run(appToken({ enabled: true })));
    expect(listed(without)).toEqual([]);
    expect(withoutLine(withList)).toEqual(withoutLine(without));
    expect(withList.details).toEqual(without.details);
    expect(withList.context.filter((l) => !l.startsWith(PREFIX))).toEqual(without.context);
    expect(without.read).not.toContain(BRANCH_EP);
  });

  it("details.requiredChecks and pinnedToGitHubActions hold settings read as settings, not the listed checks", async () => {
    const r = check5(await run(appToken({ enabled: true, required_status_checks: THREE_PINNED })));
    expect(r.details).toEqual({ requiredChecks: [], mustBeUpToDate: "unknown", pinnedToGitHubActions: [] });
  });

  it("the exit code and the summary are the same with and without the line", async () => {
    const a = await run(appToken({ enabled: true, required_status_checks: THREE_PINNED }));
    const b = await run(appToken({ enabled: true }));
    expect(exitCodeFor(true, a.checks)).toBe(exitCodeFor(true, b.checks));
    expect(exitCodeFor(true, a.checks)).toBe(2);
    const opts = { agents: ["coder-agent"], agentApps: [], gates: [], merges: 50 };
    const ra = buildRecord(a, opts);
    const rb = buildRecord(b, opts);
    expect(ra.exitCode).toBe(rb.exitCode);
    expect(ra.summary).toEqual(rb.summary);
    for (const id of a.checks.map((c) => c.id)) {
      if (id === "required_checks_fail_closed") continue;
      expect(a.checks.find((c) => c.id === id)).toEqual(b.checks.find((c) => c.id === id));
    }
  });

  it("a null or missing app_id, -1, or a name only in contexts reads as any source not ruled out, never as pinned", async () => {
    const r = check5(
      await run(
        appToken({
          enabled: true,
          required_status_checks: {
            contexts: ["ci", "lint", "docs", "legacy"],
            checks: [{ context: "ci", app_id: null }, { context: "lint" }, { context: "docs", app_id: -1 }],
          },
        }),
      ),
    );
    expect(listed(r)).toEqual([`${PREFIX}ci ${ANY}, lint ${ANY}, docs ${ANY}, legacy ${ANY}.${SUFFIX}`]);
    expect(listed(r)[0]).not.toMatch(/\(app /);
    expect(withoutLine(r)).toEqual(withoutLine(check5(await run(appToken({ enabled: true })))));
    expect(r.status).toBe("unverifiable");
  });

  it("contexts alone, with checks missing, still lists the names as any source not ruled out", async () => {
    const r = check5(await run(appToken({ enabled: true, required_status_checks: { contexts: ["ci"] } })));
    expect(listed(r)).toEqual([`${PREFIX}ci ${ANY}.${SUFFIX}`]);
    expect(withoutLine(r)).toEqual(withoutLine(check5(await run(appToken({ enabled: true })))));
  });

  it.each([
    ["enabled false", { enabled: false, required_status_checks: THREE_PINNED }, true],
    ["enabled missing", { required_status_checks: THREE_PINNED }, true],
    ['enabled "true"', { enabled: "true", required_status_checks: THREE_PINNED }, true],
    ["protected false", { enabled: true, required_status_checks: THREE_PINNED }, false],
    ['protected "true"', { enabled: true, required_status_checks: THREE_PINNED }, "true"],
    ["protection null", null, true],
    ["protection a string", "yes", true],
    ["required_status_checks null", { enabled: true, required_status_checks: null }, true],
    ["required_status_checks an array", { enabled: true, required_status_checks: [{ context: "ci", app_id: 1 }] }, true],
    ["checks missing", { enabled: true, required_status_checks: {} }, true],
    ["checks null", { enabled: true, required_status_checks: { checks: null } }, true],
    ["checks not an array", { enabled: true, required_status_checks: { checks: { context: "ci", app_id: 1 } } }, true],
    [
      "entries without a string context",
      { enabled: true, required_status_checks: { checks: [null, 7, "ci", { context: 5, app_id: 1 }, { context: "" }, { app_id: 2 }] } },
      true,
    ],
    ["contexts not strings", { enabled: true, required_status_checks: { contexts: [1, null, ""], checks: [] } }, true],
  ])("%s: no crash and no line", async (_label, protection, protected_) => {
    const a = await run(appToken(protection, protected_));
    expect(listed(check5(a))).toEqual([]);
  });

  it("malformed entries beside a well-formed one: only the well-formed one is listed", async () => {
    const r = check5(
      await run(
        appToken({
          enabled: true,
          required_status_checks: { contexts: "ci", checks: [null, { context: 5 }, { context: "ci", app_id: "15368" }, { context: "build", app_id: 42 }] },
        }),
      ),
    );
    expect(listed(r)).toEqual([`${PREFIX}ci ${ANY}, build (app 42).${SUFFIX}`]);
  });

  it("classic protection readable: no line", async () => {
    const fx = appToken({ enabled: true, required_status_checks: THREE_PINNED });
    fx.classic = classicProtection({ reviews: {}, contexts: ["test"] });
    const r = check5(await run(fx));
    expect(listed(r)).toEqual([]);
    expect(r.reasons.map((x) => x.code)).not.toContain("classic_protection_unreadable");
  });

  it("a fail from the rules: the row does not carry classic_protection_unreadable, so no line", async () => {
    const fx = appToken({ enabled: true, required_status_checks: THREE_PINNED });
    fx.rules = [[pullRequestRule(GOOD_PR_PARAMS), statusChecksRule(["test"], true, 42, 777)]];
    fx.apps = { "agent-app": ok({ id: 777, slug: "agent-app", name: "agent-app" }) };
    const runWithApp = (f: Fixture) =>
      assess({ repo: REPO, fetch: fixtureFetch(f).fetch, agents: ["coder-agent"], agentApps: ["agent-app"], now: () => new Date("2026-12-24T12:00:00Z") });
    const withList = check5(await runWithApp(fx));
    expect(withList.status).toBe("fail");
    expect(withList.reasons.map((x) => x.code)).toEqual(["required_check_pinned_to_agent_app"]);
    fx.branch = branchWith(true, { enabled: true });
    const without = check5(await runWithApp(fx));
    expect(listed(withList)).toEqual([]);
    expect(withList).toEqual(without);
  });

  it("names are bounded: control characters replaced, long names cut, at most ten listed", async () => {
    const checks = Array.from({ length: 12 }, (_, i) => ({ context: `c${i}`, app_id: i + 1 }));
    checks[0] = { context: "evil\nline\u0007", app_id: 1 };
    checks[1] = { context: "x".repeat(300), app_id: 2 };
    const r = check5(await run(appToken({ enabled: true, required_status_checks: { checks } })));
    const [line] = listed(r);
    expect(line).toBeDefined();
    expect(line).not.toMatch(/[\u0000-\u001f\u007f]/);
    const fffd = String.fromCodePoint(0xfffd);
    expect(line).toContain(`evil${fffd}line${fffd} (app 1)`);
    expect(line).toContain(`${"x".repeat(100)}${String.fromCodePoint(0x2026)} (app 2)`);
    expect(line).not.toContain("x".repeat(101));
    expect(line).toContain("c9 (app 10), and 2 more.");
    expect(line).not.toContain("c10");
  });

  it("the record validates against record-0.3 and keeps classicProtection unreadable", async () => {
    const a = await run(appToken({ enabled: true, required_status_checks: THREE_PINNED }));
    const rec = JSON.parse(serializeRecord(buildRecord(a, { agents: ["coder-agent"], agentApps: [], gates: [], merges: 50 })).bytes.toString("utf8"));
    expect(recordErrors(rec)).toEqual([]);
    expect(rec.classicProtection).toEqual({ state: "unreadable", basis: "not_permitted_or_error" });
    const row = rec.checks.find((c: { id: string }) => c.id === "required_checks_fail_closed");
    expect(row.context.some((l: string) => l.startsWith(PREFIX))).toBe(true);
  });
});
