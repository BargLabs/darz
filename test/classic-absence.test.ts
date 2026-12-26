// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// GitHub answers 404 on classic branch protection both when there is
// none and when the token may not read it. A classic token says what it may do
// in the x-oauth-scopes response header: with the repo scope and an admin user,
// it can read classic protection, so a 404 then proves there is none. Without
// that proof (fine-grained and app tokens send no scopes header) a 404 stays
// unreadable.

import { describe, expect, it } from "vitest";
import { type Assessment, assess } from "../src/assess.js";
import { buildRecord, serializeRecord } from "../src/record.js";
import {
  FORBIDDEN,
  type Fixture,
  GOOD_PR_PARAMS,
  NOT_FOUND,
  OWNER,
  REPO,
  SERVER_ERROR,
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

function repoWith(admin: boolean, scopes: string | null) {
  const body = {
    full_name: REPO,
    default_branch: "main",
    private: true,
    owner: { login: OWNER, type: "Organization" },
    permissions: { admin, maintain: admin, push: true, triage: true, pull: true },
  };
  return scopes === null ? ok(body) : ok(body, { "x-oauth-scopes": scopes });
}

async function run(fx: Fixture): Promise<Assessment> {
  return assess({ repo: REPO, fetch: fixtureFetch(fx).fetch, agents: ["coder-agent"], now: () => new Date("2026-11-22T12:00:00Z") });
}

const row = (a: Assessment, id: string) => a.checks.find((c) => c.id === id);

function rulesetsOnly(scopes: string | null, admin = true): Fixture {
  const fx = goodFixture();
  fx.repo = repoWith(admin, scopes);
  fx.classic = NOT_FOUND;
  return fx;
}

describe("classic protection absence is proven only by the token's own scopes", () => {
  it("an admin user's classic token with the repo scope that gets a 404: there is no classic protection", async () => {
    const a = await run(rulesetsOnly("repo, workflow"));
    expect(a.classicProtection).toEqual({ state: "absent", basis: "admin_token_with_repo_scope" });
    expect(row(a, "agents_cannot_bypass")?.status).toBe("pass");
    expect(row(a, "required_checks_fail_closed")?.status).toBe("pass");
  });

  it("the scope is matched as a whole word, not a prefix", async () => {
    const a = await run(rulesetsOnly("public_repo, workflow"));
    expect(a.classicProtection.state).toBe("unreadable");
  });

  it("a token with no scopes header (fine-grained or app) that gets a 404: still unreadable", async () => {
    const a = await run(rulesetsOnly(null));
    expect(a.classicProtection).toEqual({ state: "unreadable", basis: "not_permitted_or_error" });
    expect(row(a, "agents_cannot_bypass")?.status).toBe("unverifiable");
  });

  it("a user who is not an admin, even with the repo scope: still unreadable", async () => {
    const a = await run(rulesetsOnly("repo", false));
    expect(a.classicProtection.state).toBe("unreadable");
  });

  it("a 403 is never taken as absence, whatever the scopes", async () => {
    const fx = rulesetsOnly("repo");
    fx.classic = FORBIDDEN;
    expect((await run(fx)).classicProtection.state).toBe("unreadable");
  });

  it("with absence proven and no required check in the rules, check 5 fails instead of being unverifiable", async () => {
    const fx = rulesetsOnly("repo");
    fx.rules = [[pullRequestRule(GOOD_PR_PARAMS)]];
    const r = row(await run(fx), "required_checks_fail_closed");
    expect(r?.status).toBe("fail");
    expect(r?.reasons.map((x) => x.code)).toEqual(["no_required_checks"]);
  });

  it("with absence proven, an unpinned required check in the rules fails", async () => {
    const fx = rulesetsOnly("repo");
    fx.rules = [[pullRequestRule(GOOD_PR_PARAMS), statusChecksRule(["test"], true, 42, null)]];
    expect(row(await run(fx), "required_checks_fail_closed")?.reasons.map((x) => x.code)).toEqual(["required_check_unpinned"]);
  });

  it("the record names the endpoint and the basis, and validates against the schema", async () => {
    const a = await run(rulesetsOnly("repo"));
    const rec = JSON.parse(serializeRecord(buildRecord(a, { agents: ["coder-agent"], agentApps: [], gates: [], merges: 50 })).bytes.toString("utf8"));
    expect(recordErrors(rec)).toEqual([]);
    expect(rec.classicProtection).toEqual({ state: "absent", basis: "admin_token_with_repo_scope" });
    expect(row(a, "agents_cannot_bypass")?.read).toContain(`GET /repos/${REPO}/branches/main/protection`);
  });
});

// GET /branches/{branch} reports protection.enabled without administration:
// read. Seen false on rulesets-only repositories and true on classic ones, also
// for an App token that got 403 on the protection endpoint. It
// is observed, not documented, so it decides checks 1, 2, 3 and 5 only, only
// when the rules were read and are not empty, and never check 4.

const OFF_LINE =
  "Classic branch protection could not be read; GitHub's branch response reports it as off, so this row is decided from the rulesets.";
const BRANCH_EP = `GET /repos/${REPO}/branches/main`;
const PROTECTION_EP = `GET /repos/${REPO}/branches/main/protection`;
const DECIDED = ["gate_files_owned", "human_review_required", "writer_not_approver", "required_checks_fail_closed"];
const ALL = [...DECIDED, "agents_cannot_bypass"];
const OMIT = Symbol("omit");

function branchWith(protection: unknown): FakeResponse {
  const body: Record<string, unknown> = { name: "main", commit: { sha: SHA }, protected: true };
  if (protection !== OMIT) body.protection = protection;
  return ok(body);
}

const WEAK_PR_PARAMS = {
  required_approving_review_count: 0,
  dismiss_stale_reviews_on_push: false,
  require_code_owner_review: false,
  require_last_push_approval: false,
  required_review_thread_resolution: false,
};

/** Rulesets only, as on a real repository: deletion and force-push blocked, a weak pull request rule, "test" pinned to GitHub Actions. */
function darzDevRules(): unknown[][] {
  return [
    [
      { type: "deletion", ruleset_source_type: "Repository", ruleset_source: REPO, ruleset_id: 42 },
      { type: "non_fast_forward", ruleset_source_type: "Repository", ruleset_source: REPO, ruleset_id: 42 },
      pullRequestRule(WEAK_PR_PARAMS),
      statusChecksRule(["test"]),
    ],
  ];
}

/** The App token: no scopes header, no admin, 403 on classic protection. */
function appToken(protection: unknown = { enabled: false }, rules: Fixture["rules"] = darzDevRules()): Fixture {
  const fx = goodFixture();
  fx.repo = repoWith(false, null);
  fx.classic = FORBIDDEN;
  fx.branch = branchWith(protection);
  fx.rules = rules;
  return fx;
}

/** An admin user's classic token with the repo scope: a 404 proves there is no classic protection. */
function adminToken(protection: unknown = { enabled: false }, rules: Fixture["rules"] = darzDevRules()): Fixture {
  const fx = appToken(protection, rules);
  fx.repo = repoWith(true, "repo");
  fx.classic = NOT_FOUND;
  return fx;
}

const verdict = (a: Assessment, id: string) => {
  const r = row(a, id);
  return { status: r?.status, reasons: r?.reasons.map((x) => x.code) };
};

describe("classic protection off by the branch response: checks 1, 2, 3 and 5 are decided from the rulesets", () => {
  it("App token, 403, enabled false, rulesets only: checks 1, 2, 3 and 5 as with an admin token; check 4 stays unverifiable", async () => {
    const app = await run(appToken());
    const admin = await run(adminToken());
    expect(ALL.map((id) => verdict(admin, id).status)).toEqual(["fail", "fail", "fail", "fail", "pass"]);
    for (const id of DECIDED) {
      expect(verdict(app, id), id).toEqual(verdict(admin, id));
      expect(row(app, id)?.context, id).toContain(OFF_LINE);
      expect(row(app, id)?.read, id).toContain(BRANCH_EP);
      expect(row(app, id)?.reasons.map((x) => x.code), id).not.toContain("classic_protection_unreadable");
    }
    expect(verdict(app, "agents_cannot_bypass")).toEqual({ status: "unverifiable", reasons: ["classic_protection_unreadable"] });
    expect(row(app, "agents_cannot_bypass")?.context).not.toContain(OFF_LINE);
  });

  it("with an admin token the protection 404 decides, and no row carries the line", async () => {
    const admin = await run(adminToken());
    expect(admin.classicProtection).toEqual({ state: "absent", basis: "admin_token_with_repo_scope" });
    for (const id of ALL) expect(row(admin, id)?.context, id).not.toContain(OFF_LINE);
  });

  it("a ruleset that satisfies checks 1 to 3: they pass, and check 5 with them", async () => {
    const a = await run(appToken({ enabled: false }, [[pullRequestRule(GOOD_PR_PARAMS), statusChecksRule(["test"])]]));
    for (const id of DECIDED) expect(verdict(a, id), id).toEqual({ status: "pass", reasons: [] });
    expect(verdict(a, "agents_cannot_bypass")).toEqual({ status: "unverifiable", reasons: ["classic_protection_unreadable"] });
  });

  it("a 404 with no scopes header (App and fine-grained tokens) is the same as a 403", async () => {
    const fx = appToken();
    fx.classic = NOT_FOUND;
    fx.repo = repoWith(true, null);
    const a = await run(fx);
    const forbidden = await run(appToken());
    for (const id of ALL) expect(verdict(a, id), id).toEqual(verdict(forbidden, id));
    for (const id of DECIDED) expect(row(a, id)?.context, id).toContain(OFF_LINE);
  });

  const today = async (fx: Fixture) => run(fx);

  it.each([
    ["enabled true", { enabled: true }],
    ["enabled missing", {}],
    ["enabled null", { enabled: null }],
    ['enabled "false"', { enabled: "false" }],
    ["enabled 0", { enabled: 0 }],
    ["protection null", null],
  ])("%s: as today", async (_label, protection) => {
    const a = await run(appToken(protection));
    const before = await today(appToken(OMIT));
    for (const id of ALL) {
      expect(row(a, id), id).toEqual(row(before, id));
      expect(row(a, id)?.context, id).not.toContain(OFF_LINE);
    }
    for (const id of ALL) expect(row(before, id)?.reasons.map((x) => x.code), id).toContain("classic_protection_unreadable");
  });

  it("protection missing from the branch response: unverifiable, as today", async () => {
    const a = await run(appToken(OMIT));
    for (const id of ALL) {
      expect(row(a, id)?.status, id).toBe("unverifiable");
      expect(row(a, id)?.reasons.map((x) => x.code), id).toContain("classic_protection_unreadable");
      expect(row(a, id)?.context, id).not.toContain(OFF_LINE);
    }
  });

  it("enabled false with no rules: as today (a protected branch with no rules must have classic protection)", async () => {
    const a = await run(appToken({ enabled: false }, [[]]));
    const before = await today(appToken(OMIT, [[]]));
    for (const id of ALL) {
      expect(row(a, id), id).toEqual(row(before, id));
      expect(row(a, id)?.context, id).not.toContain(OFF_LINE);
    }
    expect(verdict(a, "human_review_required")).toEqual({ status: "unverifiable", reasons: ["classic_protection_unreadable"] });
  });

  it("enabled false with unreadable rules: as today", async () => {
    const a = await run(appToken({ enabled: false }, SERVER_ERROR));
    const before = await today(appToken(OMIT, SERVER_ERROR));
    for (const id of ALL) {
      expect(row(a, id), id).toEqual(row(before, id));
      expect(row(a, id)?.context, id).not.toContain(OFF_LINE);
    }
    expect(row(a, "human_review_required")?.reasons.map((x) => x.code)).toContain("classic_protection_unreadable");
  });

  it("classic protection read while the branch says enabled false: the protection read wins", async () => {
    const fx = appToken();
    fx.classic = classicProtection({ reviews: {}, contexts: ["test"] });
    const before = appToken(OMIT);
    before.classic = fx.classic;
    const a = await run(fx);
    const b = await run(before);
    expect(a.classicProtection).toEqual({ state: "present", basis: "read" });
    for (const id of ALL) {
      expect(row(a, id), id).toEqual(row(b, id));
      expect(row(a, id)?.context, id).not.toContain(OFF_LINE);
    }
    expect(verdict(a, "human_review_required")).toEqual({ status: "pass", reasons: [] });
    expect(row(a, "human_review_required")?.read).toContain(PROTECTION_EP);
  });

  it.each([
    ["protected missing", OMIT],
    ["protected null", null],
    ['protected "true"', "true"],
  ])("enabled false with %s: checks 1, 2, 3 and 5 stay unreadable", async (_label, value) => {
    const fx = appToken();
    const body: Record<string, unknown> = { name: "main", commit: { sha: SHA }, protection: { enabled: false } };
    if (value !== OMIT) body.protected = value;
    fx.branch = ok(body);
    const a = await run(fx);
    for (const id of DECIDED) {
      expect(row(a, id)?.reasons.map((x) => x.code), id).toContain("classic_protection_unreadable");
      expect(row(a, id)?.context, id).not.toContain(OFF_LINE);
    }
  });

  it("a rule without its parameters: the undecided rows do not say they were decided", async () => {
    const { parameters: _omitted, ...bare } = pullRequestRule(GOOD_PR_PARAMS) as Record<string, unknown>;
    const a = await run(appToken({ enabled: false }, [[bare, statusChecksRule(["test"], true, 42, null)]]));
    expect(row(a, "human_review_required")?.reasons.map((x) => x.code)).toContain("field_missing");
    for (const id of DECIDED) {
      const r = row(a, id);
      const decided = r?.status === "pass" || r?.status === "fail";
      expect(r?.context.includes(OFF_LINE), `${id} ${r?.status}`).toBe(decided);
    }
    expect(DECIDED.map((id) => row(a, id)?.status)).toEqual(["unverifiable", "unverifiable", "unverifiable", "fail"]);
  });

  it("the record keeps classicProtection unreadable, and validates against record-0.3", async () => {
    const a = await run(appToken());
    expect(a.classicProtection).toEqual({ state: "unreadable", basis: "not_permitted_or_error" });
    const rec = JSON.parse(serializeRecord(buildRecord(a, { agents: ["coder-agent"], agentApps: [], gates: [], merges: 50 })).bytes.toString("utf8"));
    expect(recordErrors(rec)).toEqual([]);
    expect(rec.classicProtection).toEqual({ state: "unreadable", basis: "not_permitted_or_error" });
  });
});
