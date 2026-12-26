// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// GitHub's ruleset setting "Require an additional approval for unattributed
// Copilot pull requests" (require_extra_approval_for_unattributed_changes).
// Check 2 reports it in its details. It decides nothing: GitHub applies it to
// pull requests Copilot opens for no person, not to other agents' ones.

import { describe, expect, it } from "vitest";
import { type Assessment, assess } from "../src/assess.js";
import {
  FORBIDDEN,
  type Fixture,
  GOOD_PR_PARAMS,
  REPO,
  classicProtection,
  fixtureFetch,
  goodFixture,
  pullRequestRule,
  statusChecksRule,
} from "./fixtures/github.js";

const FIELD = "require_extra_approval_for_unattributed_changes";

async function run(rules: unknown[] | "unreadable", change: (fx: Fixture) => void = () => {}): Promise<Assessment> {
  const fx = goodFixture();
  fx.rules = rules === "unreadable" ? FORBIDDEN : [rules];
  change(fx);
  return assess({
    repo: REPO,
    fetch: fixtureFetch(fx).fetch,
    agents: ["coder-agent"],
    now: () => new Date("2026-11-20T12:00:00Z"),
  });
}

const rule = (extra: Record<string, unknown>, id = 42) => pullRequestRule({ ...GOOD_PR_PARAMS, ...extra }, id);
const check2 = (a: Assessment) => a.checks.find((c) => c.id === "human_review_required");
const reported = (a: Assessment) => check2(a)?.details?.extraApprovalForCopilot;

describe("check 2 reports the extra approval for unattributed Copilot pull requests", () => {
  const cases: Array<[string, unknown[] | "unreadable", unknown]> = [
    ["on", [rule({ [FIELD]: true })], true],
    ["off", [rule({ [FIELD]: false })], false],
    ["on, but its ruleset requires no approval, so it has no effect", [rule({ [FIELD]: true, required_approving_review_count: 0 })], false],
    ["missing from the response", [rule({})], "unknown"],
    ["missing, but its ruleset requires no approval", [rule({ required_approving_review_count: 0 })], false],
    ["not a boolean", [rule({ [FIELD]: "true" })], "unknown"],
    ["on, with the approval count missing", [rule({ [FIELD]: true, required_approving_review_count: undefined })], "unknown"],
    ["off, with the approval count missing", [rule({ [FIELD]: false, required_approving_review_count: undefined })], false],
    ["on in one of two rulesets", [rule({ [FIELD]: false }), rule({ [FIELD]: true }, 43)], true],
    ["missing in the first ruleset and on in the second", [rule({}), rule({ [FIELD]: true }, 43)], true],
    ["missing in one of two rulesets and off in the other", [rule({ [FIELD]: false }), rule({}, 43)], "unknown"],
    [
      "on only in the ruleset that requires no approval",
      [rule({ [FIELD]: false }), rule({ [FIELD]: true, required_approving_review_count: 0 }, 43)],
      false,
    ],
    ["not there: no pull request rule", [statusChecksRule(["test"])], false],
    ["unreadable", "unreadable", "unknown"],
  ];
  for (const [name, rules, expected] of cases) {
    it(name, async () => {
      expect(reported(await run(rules))).toBe(expected);
    });
  }

  it("classic protection has no such setting", async () => {
    const a = await run([statusChecksRule(["test"])], (fx) => {
      fx.classic = classicProtection({ reviews: {}, contexts: ["test"] });
    });
    expect(check2(a)?.status).toBe("pass");
    expect(reported(a)).toBe(false);
  });

  it("changes nothing else: every row is the same whether it is on, off or missing", async () => {
    const rows = async (extra: Record<string, unknown>) =>
      (await run([rule(extra), statusChecksRule(["test"])])).checks.map((c) =>
        c.id === "human_review_required" ? { ...c, details: undefined } : c,
      );
    const on = await rows({ [FIELD]: true });
    expect(on.find((c) => c.id === "human_review_required")?.status).toBe("pass");
    expect(on.find((c) => c.id === "writer_not_approver")?.status).toBe("pass");
    expect(await rows({ [FIELD]: false })).toEqual(on);
    expect(await rows({})).toEqual(on);
  });
});
