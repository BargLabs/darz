// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { main } from "../src/cli.js";
import { TOOL_VERSION } from "../src/version.js";
import { FORBIDDEN, NOT_FOUND, REPO, fixtureFetch, goodFixture, pullRequestRule, ruleset } from "./fixtures/github.js";
import { recordErrors, sarifErrors } from "./helpers/schemas.js";

const SENTINEL = "ghp_DARZ_SENTINEL_TOKEN_must_never_appear_0123456789";

async function cli(args: string[], fx = goodFixture(), env: Record<string, string> = { GITHUB_TOKEN: SENTINEL }, fetchOverride?: any) {
  const out = mkdtempSync(join(tmpdir(), "darz-test-"));
  let stdout = "";
  let stderr = "";
  const code = await main(["--out", out, ...args], {
    env,
    fetch: fetchOverride ?? fixtureFetch(fx).fetch,
    stdout: (s: string) => {
      stdout += s;
    },
    stderr: (s: string) => {
      stderr += s;
    },
    now: () => new Date("2026-11-20T12:00:00Z"),
  });
  const files = Object.fromEntries(readdirSync(out).map((f) => [f, readFileSync(join(out, f), "utf8")]));
  return { code, stdout, stderr, files, out };
}

describe("exit codes", () => {
  it("0: every check passed", async () => {
    const r = await cli([REPO, "--agent", "coder-agent"]);
    expect(r.code).toBe(0);
  });

  it("1: any check failed", async () => {
    const fx = goodFixture();
    fx.rules = [[pullRequestRule({ required_approving_review_count: 0 })]];
    expect((await cli([REPO, "--agent", "coder-agent"], fx)).code).toBe(1);
  });

  it("2: none failed, but at least one is unverifiable", async () => {
    const fx = goodFixture();
    fx.collaborators = FORBIDDEN;
    const r = await cli([REPO, "--agent", "coder-agent"], fx);
    expect(r.code).toBe(2);
  });

  it("2 and never 0 when the only unverifiable rows are no_agent_identities", async () => {
    const fx = goodFixture();
    fx.pulls = [{ number: 6, author: "alice", files: [["README.md"]] }];
    expect((await cli([REPO], fx)).code).toBe(2);
  });

  it("3: the repository itself could not be read", async () => {
    const fx = goodFixture();
    fx.repo = NOT_FOUND;
    const r = await cli([REPO, "--agent", "coder-agent"], fx);
    expect(r.code).toBe(3);
    expect(r.files["darz-record.json"]).toBeDefined();
  });

  it("64: a usage error", async () => {
    expect((await cli([])).code).toBe(64);
    expect((await cli(["not-a-repo"])).code).toBe(64);
    expect((await cli([REPO, "--merges", "0"])).code).toBe(64);
    expect((await cli([REPO, "--bogus"])).code).toBe(64);
    expect((await cli([REPO, "--agent-app", "coder-app=abc"])).code).toBe(64);
    expect((await cli([REPO, "--agent-app", "coder-app=0"])).code).toBe(64);
  });

  it("64: an empty value, in either form, never becomes an agent identity", async () => {
    for (const args of [["--agent="], ["--agent-app="], ["--agent", ""], ["--agent-app", ""], ["--gate="], ["--out="]]) {
      const r = await cli([REPO, ...args]);
      expect(r.code, args.join(" ")).toBe(64);
      expect(r.stderr).toMatch(/needs a value/);
    }
  });
});

describe("outputs", () => {
  it("prints one line per check and writes the record, its SHA-256, its in-toto Statement and the SARIF", async () => {
    const r = await cli([REPO, "--agent", "coder-agent"]);
    for (const id of [
      "gate_files_owned",
      "human_review_required",
      "writer_not_approver",
      "agents_cannot_bypass",
      "required_checks_fail_closed",
      "agent_merges_touching_gates",
    ]) {
      expect(r.stdout.split("\n").filter((l) => l.includes(id))).toHaveLength(1);
    }
    expect(Object.keys(r.files).sort()).toEqual([
      "darz-record.intoto.json",
      "darz-record.json",
      "darz-record.json.sha256",
      "darz.sarif",
    ]);
    const record = r.files["darz-record.json"] as string;
    const { createHash } = await import("node:crypto");
    const hex = createHash("sha256").update(Buffer.from(record, "utf8")).digest("hex");
    expect(r.files["darz-record.json.sha256"]).toBe(`${hex}  darz-record.json\n`);
    expect(recordErrors(JSON.parse(record))).toEqual([]);
    expect(sarifErrors(JSON.parse(r.files["darz.sarif"] as string))).toEqual([]);
  });

  it("records the inputs needed to re-run", async () => {
    const r = await cli([REPO, "--agent", "coder-agent", "--agent-app", "fixer", "--gate", "Makefile", "--merges", "20"]);
    const rec = JSON.parse(r.files["darz-record.json"] as string);
    expect(rec.options).toEqual({
      agentApps: ["fixer"],
      agents: ["coder-agent"],
      gates: ["Makefile"],
      graphqlRulesetRoles: false,
      merges: 20,
      ref: null,
    });
  });

  const roleBypassFixture = () => {
    const fx = goodFixture();
    fx.rulesets = { 42: ruleset(42, [{ actor_id: 4, actor_type: "RepositoryRole", bypass_mode: "always" }]) };
    return fx;
  };

  it("--graphql-ruleset-roles is recorded, and without it Darz sends no POST", async () => {
    const f = fixtureFetch(roleBypassFixture());
    const out = mkdtempSync(join(tmpdir(), "darz-test-"));
    await main([REPO, "--out", out, "--agent", "coder-agent"], { env: {}, fetch: f.fetch, stdout: () => {}, stderr: () => {} });
    expect(f.calls.every((c) => c.method === "GET")).toBe(true);
    const g = fixtureFetch(roleBypassFixture());
    const out2 = mkdtempSync(join(tmpdir(), "darz-test-"));
    await main([REPO, "--out", out2, "--agent", "coder-agent", "--graphql-ruleset-roles"], { env: {}, fetch: g.fetch, stdout: () => {}, stderr: () => {} });
    expect(g.calls.some((c) => c.method === "POST" && c.url === "https://api.github.com/graphql")).toBe(true);
    const rec = JSON.parse(readFileSync(join(out2, "darz-record.json"), "utf8"));
    expect(rec.options.graphqlRulesetRoles).toBe(true);
    expect(rec.reads.some((r: { endpoint: string }) => r.endpoint === "POST /graphql#rulesetBypassRoles")).toBe(true);
    expect(recordErrors(rec)).toEqual([]);
  });

  it("--graphql-ruleset-roles=true and =false are accepted; any other value is a usage error", async () => {
    for (const [arg, posts] of [["--graphql-ruleset-roles=true", true], ["--graphql-ruleset-roles=false", false]] as const) {
      const f = fixtureFetch(roleBypassFixture());
      const out = mkdtempSync(join(tmpdir(), "darz-test-"));
      const code = await main([REPO, "--out", out, "--agent", "coder-agent", arg], { env: {}, fetch: f.fetch, stdout: () => {}, stderr: () => {} });
      expect(code).not.toBe(64);
      expect(f.calls.some((c) => c.method === "POST")).toBe(posts);
      expect(JSON.parse(readFileSync(join(out, "darz-record.json"), "utf8")).options.graphqlRulesetRoles).toBe(posts);
    }
    let err = "";
    const code = await main([REPO, "--graphql-ruleset-roles=yes"], { env: {}, fetch: fixtureFetch(goodFixture()).fetch, stdout: () => {}, stderr: (s) => (err += s) });
    expect(code).toBe(64);
    expect(err).toMatch(/--graphql-ruleset-roles/);
  });

  it("options.graphqlRulesetRoles records what was asked; the reads say whether the reader ran", async () => {
    const fx = roleBypassFixture();
    fx.repo = NOT_FOUND;
    const f = fixtureFetch(fx);
    const out = mkdtempSync(join(tmpdir(), "darz-test-"));
    await main([REPO, "--out", out, "--agent", "coder-agent", "--graphql-ruleset-roles"], { env: {}, fetch: f.fetch, stdout: () => {}, stderr: () => {} });
    const rec = JSON.parse(readFileSync(join(out, "darz-record.json"), "utf8"));
    expect(rec.options.graphqlRulesetRoles).toBe(true);
    expect(rec.reads.some((r: { endpoint: string }) => r.endpoint.startsWith("POST "))).toBe(false);
    expect(f.calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("--version prints the version", async () => {
    let s = "";
    const code = await main(["--version"], { env: {}, fetch: fixtureFetch(goodFixture()).fetch, stdout: (x) => (s += x), stderr: () => {} });
    expect(code).toBe(0);
    expect(s.trim()).toBe(`darz ${TOOL_VERSION}`);
  });
});

describe("the token", () => {
  function assertAbsent(r: { stdout: string; stderr: string; files: Record<string, string> }) {
    expect(r.stdout).not.toContain(SENTINEL);
    expect(r.stderr).not.toContain(SENTINEL);
    for (const [name, body] of Object.entries(r.files)) {
      expect(body, name).not.toContain(SENTINEL);
    }
  }

  it("never appears in stdout, stderr, the record or the SARIF", async () => {
    const r = await cli([REPO, "--agent", "coder-agent"]);
    assertAbsent(r);
    expect(r.code).toBe(0);
  });

  it("never appears even when a response or a network error echoes it", async () => {
    const fx = goodFixture();
    fx.collaborators = { status: 403, body: { message: `bad credentials ${SENTINEL}` } };
    fx.extra[`/repos/${REPO}/branches/main/protection`] = { status: 500, body: { message: SENTINEL } };
    assertAbsent(await cli([REPO, "--agent", "coder-agent"], fx));
    const throwing = async () => {
      throw new Error(`connect failed with token ${SENTINEL}`);
    };
    assertAbsent(await cli([REPO], fx, { GITHUB_TOKEN: SENTINEL }, throwing));
  });

  it("is read from the variable named by --token-env", async () => {
    const f = fixtureFetch(goodFixture());
    const out = mkdtempSync(join(tmpdir(), "darz-test-"));
    let stdout = "";
    await main([REPO, "--out", out, "--token-env", "MY_TOKEN"], {
      env: { MY_TOKEN: SENTINEL, GITHUB_TOKEN: "other" },
      fetch: f.fetch,
      stdout: (s) => (stdout += s),
      stderr: () => {},
    });
    expect(f.calls[0]?.headers.authorization).toBe(`Bearer ${SENTINEL}`);
    expect(stdout).not.toContain(SENTINEL);
  });

  it("calls no host other than the API URL", async () => {
    const f = fixtureFetch(goodFixture());
    const out = mkdtempSync(join(tmpdir(), "darz-test-"));
    await main([REPO, "--out", out, "--agent", "coder-agent"], { env: {}, fetch: f.fetch, stdout: () => {}, stderr: () => {} });
    expect(f.calls.length).toBeGreaterThan(10);
    expect(f.calls.every((c) => c.url.startsWith("https://api.github.com/"))).toBe(true);
    expect(f.calls.every((c) => c.method === "GET")).toBe(true);
  });

  it("refuses an API URL that carries credentials", async () => {
    expect((await cli([REPO, "--api-url", "https://user:secret@api.github.com"])).code).toBe(64);
  });
});

const NOW = () => new Date("2026-11-20T12:00:00Z");

interface Run {
  code: number;
  stdout: string;
  stderr: string;
  out: string;
  files: Record<string, Buffer>;
  calls: { url: string; method: string; headers: Record<string, string | undefined> }[];
  ghHosts: string[];
}

async function run(
  argv: (out: string) => string[],
  opts: {
    env?: Record<string, string>;
    fx?: ReturnType<typeof goodFixture>;
    gh?: (host: string) => Promise<string | undefined>;
    runCejel?: (args: string[]) => Promise<number | undefined>;
    runDunstan?: (args: string[], env: Record<string, string | undefined>) => Promise<number | undefined>;
  } = {},
): Promise<Run> {
  const out = join(mkdtempSync(join(tmpdir(), "darz-test-")), "out");
  const f = fixtureFetch(opts.fx ?? goodFixture());
  const ghHosts: string[] = [];
  let stdout = "";
  let stderr = "";
  const code = await main(argv(out), {
    env: opts.env ?? {},
    fetch: f.fetch,
    stdout: (s) => (stdout += s),
    stderr: (s) => (stderr += s),
    now: NOW,
    ghToken: async (host: string) => {
      ghHosts.push(host);
      return opts.gh ? opts.gh(host) : undefined;
    },
    ...(opts.runCejel ? { runCejel: opts.runCejel } : {}),
    ...(opts.runDunstan ? { runDunstan: opts.runDunstan } : {}),
  });
  const files = existsSync(out) ? Object.fromEntries(readdirSync(out).map((n) => [n, readFileSync(join(out, n))])) : {};
  return { code, stdout, stderr, out, files, calls: f.calls as Run["calls"], ghHosts };
}

describe("darz gate", () => {
  const cases: [string, () => ReturnType<typeof goodFixture>, string[]][] = [
    ["passing", goodFixture, ["--agent", "coder-agent"]],
    [
      "failing",
      () => {
        const fx = goodFixture();
        fx.rules = [[pullRequestRule({ required_approving_review_count: 0 })]];
        return fx;
      },
      ["--agent", "coder-agent", "--gate", "Makefile", "--merges", "20"],
    ],
    [
      "unverifiable",
      () => {
        const fx = goodFixture();
        fx.collaborators = FORBIDDEN;
        return fx;
      },
      [],
    ],
  ];
  it.each(cases)("writes the same bytes and exits the same as the bare form (%s)", async (_name, fx, extra) => {
    const env = { GITHUB_TOKEN: SENTINEL };
    const bare = await run((out) => [REPO, "--out", out, ...extra], { env, fx: fx() });
    const gate = await run((out) => ["gate", REPO, "--out", out, ...extra], { env, fx: fx() });
    expect(gate.code).toBe(bare.code);
    expect(Object.keys(gate.files).sort()).toEqual([
      "darz-record.intoto.json",
      "darz-record.json",
      "darz-record.json.sha256",
      "darz.sarif",
    ]);
    expect(Object.keys(gate.files).sort()).toEqual(Object.keys(bare.files).sort());
    for (const name of Object.keys(bare.files)) {
      expect((gate.files[name] as Buffer).equals(bare.files[name] as Buffer), name).toBe(true);
    }
    expect(gate.stdout.split(gate.out).join("<out>")).toBe(bare.stdout.split(bare.out).join("<out>"));
    expect(gate.stderr).toBe(bare.stderr);
  });

  it("is a subcommand only as the first argument", async () => {
    const r = await run((out) => ["--out", out, "gate", REPO]);
    expect(r.code).toBe(64);
    expect(r.calls).toEqual([]);
  });

  it("gives the same usage errors as the bare form", async () => {
    for (const args of [[], ["not-a-repo"], [REPO, "--merges", "0"], [REPO, "--bogus"]]) {
      const r = await run(() => ["gate", ...args]);
      expect(r.code, args.join(" ")).toBe(64);
      expect(r.calls).toEqual([]);
    }
  });

  it("gate --version prints the version", async () => {
    const r = await run(() => ["gate", "--version"]);
    expect(r.code).toBe(0);
    expect(r.stdout.trim()).toBe(`darz ${TOOL_VERSION}`);
  });
});

// The claim check is Dunstan's (AGPL-3.0-only). darz claim runs Dunstan's own command,
// `dunstan check`, as a separate program: Darz neither bundles nor imports Dunstan.
// test/dunstan-run.test.ts runs it against a stand-in `dunstan` on PATH.
describe("darz claim runs dunstan check", () => {
  const ARGS = [REPO, "--pr", "12", "--report", "a report & 100% \"done\" ^.json"];
  type Seen = { args: string[]; env: Record<string, string | undefined> };
  const recorder = (exit: number | undefined, seen: Seen[]) => async (args: string[], env: Record<string, string | undefined>) => {
    seen.push({ args, env });
    return exit;
  };

  for (const exit of [0, 1, 2, 3]) {
    it(`passes its arguments to dunstan check unchanged and exits with dunstan's code ${exit}`, async () => {
      const seen: Seen[] = [];
      const r = await run(() => ["claim", ...ARGS], { env: { GITHUB_TOKEN: SENTINEL }, runDunstan: recorder(exit, seen) });
      expect(seen.map((s) => s.args)).toEqual([["check", ...ARGS]]);
      expect(r.code).toBe(exit);
      expect(r.stdout).toBe("");
      expect(r.stderr).toBe("");
      expect(r.calls).toEqual([]);
    });
  }

  it("passes a run ended by a signal on as 70", async () => {
    const r = await run(() => ["claim", ...ARGS], { runDunstan: async () => 70 });
    expect(r.code).toBe(70);
  });

  it("when dunstan is not installed, says how to get it, exits 64 and writes nothing", async () => {
    for (const runDunstan of [async () => undefined, undefined]) {
      const r = await run((out) => ["claim", ...ARGS, "--out", out], runDunstan ? { runDunstan } : {});
      expect(r.code).toBe(64);
      expect(r.stdout).toBe("");
      expect(r.stderr).toMatch(/^darz claim: /);
      expect(r.stderr).toContain("dunstan check");
      expect(r.stderr).toContain("npm install --global dunstan");
      expect(r.stderr).toContain("AGPL-3.0-only");
      expect(r.stderr.split("\n")).toHaveLength(2);
      expect(r.calls).toEqual([]);
      expect(existsSync(r.out)).toBe(false);
    }
  });

  for (const flag of ["--help", "-h"]) {
    it(`darz claim ${flag} prints its usage, exits 0 and does not run dunstan`, async () => {
      let ran = false;
      const r = await run(() => ["claim", flag], { runDunstan: async () => ((ran = true), 0) });
      expect(r.code).toBe(0);
      expect(ran).toBe(false);
      expect(r.stdout).toMatch(/^Usage: darz claim /);
      expect(r.stdout).toContain("dunstan check");
      expect(r.stdout).toContain("dunstan check --help");
      expect(r.stdout).toContain("npm install --global dunstan");
      expect(r.stdout).toContain("AGPL-3.0-only");
      expect(r.stderr).toBe("");
      expect(r.ghHosts).toEqual([]);
    });
  }

  it("darz claim with no arguments prints its usage to stderr, exits 64 and does not run dunstan", async () => {
    let ran = false;
    const r = await run(() => ["claim"], { runDunstan: async () => ((ran = true), 0) });
    expect(r.code).toBe(64);
    expect(ran).toBe(false);
    expect(r.stdout).toBe("");
    expect(r.stderr).toMatch(/Usage: darz claim /);
    expect(r.ghHosts).toEqual([]);
  });

  // dunstan check reads GITHUB_TOKEN. Darz finds a token in the order darz gate does
  // (GITHUB_TOKEN, then the gh CLI's sign-in) and hands it over in the environment only.
  it("with GITHUB_TOKEN set, passes the environment as it is and does not ask gh", async () => {
    const seen: Seen[] = [];
    const r = await run(() => ["claim", ...ARGS], {
      env: { GITHUB_TOKEN: SENTINEL, OTHER: "kept" },
      gh: async () => "gho_from_gh_should_not_be_used",
      runDunstan: recorder(0, seen),
    });
    expect(r.code).toBe(0);
    expect(r.ghHosts).toEqual([]);
    expect(seen[0]?.env).toEqual({ GITHUB_TOKEN: SENTINEL, OTHER: "kept" });
  });

  for (const env of [{}, { GITHUB_TOKEN: "" }] as Record<string, string>[]) {
    it(`with GITHUB_TOKEN ${"GITHUB_TOKEN" in env ? "empty" : "unset"}, hands the gh sign-in token to dunstan in its environment only`, async () => {
      const seen: Seen[] = [];
      const r = await run(() => ["claim", ...ARGS], {
        env: { ...env, OTHER: "kept" },
        gh: async () => `${SENTINEL}\n`,
        runDunstan: recorder(1, seen),
      });
      expect(r.code).toBe(1);
      expect(r.ghHosts).toEqual(["github.com"]);
      expect(seen).toHaveLength(1);
      expect(seen[0]?.env).toEqual({ OTHER: "kept", GITHUB_TOKEN: SENTINEL });
      for (const a of seen[0]?.args ?? []) expect(a).not.toContain(SENTINEL);
      expect(r.stdout).not.toContain(SENTINEL);
      expect(r.stderr).not.toContain(SENTINEL);
    });
  }

  it("with no token anywhere, runs dunstan with the environment as it is", async () => {
    const seen: Seen[] = [];
    const r = await run(() => ["claim", ...ARGS], { env: { OTHER: "kept" }, runDunstan: recorder(3, seen) });
    expect(r.code).toBe(3);
    expect(r.ghHosts).toEqual(["github.com"]);
    expect(seen[0]?.env).toEqual({ OTHER: "kept" });
  });

  it("the not-installed line never carries the token", async () => {
    const r = await run(() => ["claim", ...ARGS], { gh: async () => SENTINEL, runDunstan: async () => undefined });
    expect(r.code).toBe(64);
    expect(r.stderr).not.toContain(SENTINEL);
  });
});

// The release certificate is Cejel's (AGPL-3.0-only). darz attest runs Cejel's own command,
// `cejel attest`, as a separate program: Darz neither bundles nor imports Cejel, so the two
// cannot give different answers on the same inputs.
describe("darz attest runs cejel attest", () => {
  const ARGS = [REPO, "--release", "v1.2.0", "--gate", "darz-record.json", "--out", "cert"];

  for (const exit of [0, 1, 2, 64]) {
    it(`passes its arguments to cejel attest unchanged and exits with cejel's code ${exit}`, async () => {
      const seen: string[][] = [];
      const r = await run(() => ["attest", ...ARGS], {
        env: { GITHUB_TOKEN: SENTINEL },
        runCejel: async (args) => {
          seen.push(args);
          return exit;
        },
      });
      expect(seen).toEqual([["attest", ...ARGS]]);
      expect(r.code).toBe(exit);
      expect(r.stdout).toBe("");
      expect(r.stderr).toBe("");
      expect(r.calls).toEqual([]);
      expect(r.ghHosts).toEqual([]);
    });
  }

  it("when cejel is not installed, says how to get it, exits 64 and writes nothing", async () => {
    for (const runCejel of [async () => undefined, undefined]) {
      const r = await run((out) => ["attest", ...ARGS.slice(0, -2), "--out", out], runCejel ? { runCejel } : {});
      expect(r.code).toBe(64);
      expect(r.stdout).toBe("");
      expect(r.stderr).toMatch(/^darz attest: /);
      expect(r.stderr).toContain("cejel attest");
      expect(r.stderr).toContain("@cejel/cejel");
      expect(r.stderr).toContain("AGPL-3.0-only");
      expect(r.calls).toEqual([]);
      expect(existsSync(r.out)).toBe(false);
    }
  });

  it("darz attest --help prints its usage, exits 0 and does not run cejel", async () => {
    let ran = false;
    const r = await run(() => ["attest", "--help"], { runCejel: async () => ((ran = true), 0) });
    expect(r.code).toBe(0);
    expect(ran).toBe(false);
    expect(r.stdout).toMatch(/^Usage: darz attest /);
    expect(r.stdout).toContain("cejel attest");
    expect(r.stdout).toContain("@cejel/cejel");
  });

  it("darz attest with no arguments is a usage error and does not run cejel", async () => {
    let ran = false;
    const r = await run(() => ["attest"], { runCejel: async () => ((ran = true), 0) });
    expect(r.code).toBe(64);
    expect(ran).toBe(false);
    expect(r.stderr).toMatch(/Usage: darz attest /);
  });
});

describe("help", () => {
  it("darz --help lists gate, claim and attest as available, then points to darz gate --help", async () => {
    const r = await run(() => ["--help"]);
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/^\s+gate\s.*$/m);
    expect(r.stdout).toMatch(/^\s+claim\s.*dunstan check.*$/m);
    expect(r.stdout).not.toContain("planned");
    expect(r.stdout).toMatch(/^\s+attest\s.*cejel attest.*$/m);
    expect(r.stdout).not.toMatch(/^\s+attest\s.*planned.*$/m);
    expect(r.stdout).not.toMatch(/^\s+gate\s.*planned.*$/m);
    expect(r.stdout.indexOf("darz gate --help")).toBeGreaterThan(r.stdout.indexOf("attest"));
    expect(r.stdout).not.toContain("--agent-app");
  });

  it("darz with no arguments is still a usage error, and shows the same commands", async () => {
    const r = await run(() => []);
    expect(r.code).toBe(64);
    expect(r.stderr).toMatch(/^\s+claim\s.*dunstan check.*$/m);
    expect(r.stderr).toContain("darz gate --help");
  });

  it("darz gate --help shows the options under the gate usage line, and says the bare form still works", async () => {
    const r = await run(() => ["gate", "--help"]);
    expect(r.code).toBe(0);
    expect(r.stdout.startsWith("Usage: darz gate <owner>/<repo> [options]\n")).toBe(true);
    expect(r.stdout).toMatch(/darz <owner>\/<repo>.*still works/);
    for (const flag of ["--agent", "--agent-app", "--gate", "--merges", "--out", "--api-url", "--token-env", "--ref", "--graphql-ruleset-roles"]) {
      expect(r.stdout).toContain(`  ${flag}`);
    }
  });
});

describe("where the token comes from", () => {
  const GH = "gho_DARZ_GH_SENTINEL_never_print_0123456789";
  const auth = (r: Run) => r.calls.map((c) => c.headers.authorization);

  it("1. --token-env names the only source: set, it is used and gh is never asked", async () => {
    const r = await run((out) => [REPO, "--out", out, "--token-env", "MY_TOKEN"], {
      env: { MY_TOKEN: SENTINEL, GITHUB_TOKEN: "other" },
      gh: async () => GH,
    });
    expect(r.ghHosts).toEqual([]);
    expect(new Set(auth(r))).toEqual(new Set([`Bearer ${SENTINEL}`]));
    expect(r.stderr).toContain("darz: token: MY_TOKEN\n");
  });

  it("1. --token-env naming an empty or unset variable never falls back to GITHUB_TOKEN or gh", async () => {
    for (const env of [{ MY_TOKEN: "" }, {}, { MY_TOKEN: "", GITHUB_TOKEN: "other" }] as Record<string, string>[]) {
      const r = await run((out) => [REPO, "--out", out, "--token-env", "MY_TOKEN"], { env, gh: async () => GH });
      expect(r.ghHosts).toEqual([]);
      expect(auth(r).every((a) => a === undefined)).toBe(true);
      expect(r.stderr).toMatch(/no token in MY_TOKEN/);
    }
    const r = await run((out) => [REPO, "--out", out, "--token-env", "GITHUB_TOKEN"], { env: { GITHUB_TOKEN: "" }, gh: async () => GH });
    expect(r.ghHosts).toEqual([]);
  });

  it("2. GITHUB_TOKEN, when set, is used and gh is never asked", async () => {
    const r = await run((out) => [REPO, "--out", out], { env: { GITHUB_TOKEN: SENTINEL }, gh: async () => GH });
    expect(r.ghHosts).toEqual([]);
    expect(new Set(auth(r))).toEqual(new Set([`Bearer ${SENTINEL}`]));
    expect(r.stderr).toContain("darz: token: GITHUB_TOKEN\n");
  });

  it("3. GITHUB_TOKEN unset or empty: gh is asked for github.com, and its token is used", async () => {
    for (const env of [{}, { GITHUB_TOKEN: "" }] as Record<string, string>[]) {
      const r = await run((out) => [REPO, "--out", out, "--agent", "coder-agent"], { env, gh: async () => GH });
      expect(r.ghHosts).toEqual(["github.com"]);
      expect(new Set(auth(r))).toEqual(new Set([`Bearer ${GH}`]));
      expect(r.stderr).toContain("darz: token: gh auth token (github.com)\n");
      expect(r.code).toBe(0);
    }
  });

  it("3. with --api-url, gh is asked for that host", async () => {
    for (const [url, host] of [
      ["https://ghe.example.com/api/v3", "ghe.example.com"],
      ["https://api.github.com", "github.com"],
      ["https://ghe.example.com:8443/api/v3/", "ghe.example.com:8443"],
      ["https://api.acme.ghe.com", "acme.ghe.com"],
    ] as const) {
      const r = await run((out) => [REPO, "--out", out, "--api-url", url], { gh: async () => undefined });
      expect(r.ghHosts, url).toEqual([host]);
    }
  });

  it("4. gh giving nothing (missing, non-zero, timeout, empty, throwing) falls through to the unauthenticated message", async () => {
    const failures: (() => Promise<string | undefined>)[] = [
      async () => undefined,
      async () => "",
      async () => "   \n",
      async () => {
        throw new Error("spawn gh ENOENT");
      },
    ];
    for (const gh of failures) {
      const r = await run((out) => [REPO, "--out", out], { gh });
      expect(r.ghHosts).toEqual(["github.com"]);
      expect(auth(r).every((a) => a === undefined)).toBe(true);
      expect(r.stderr).not.toMatch(/darz: token:/);
      expect(r.stderr).toMatch(/GITHUB_TOKEN/);
      expect(r.stderr).toMatch(/gh auth login/);
      expect(r.stderr).toMatch(/60 an hour/);
      expect(r.code).not.toBe(70);
    }
  });

  it("a token from gh never appears in stdout, stderr or any output file", async () => {
    const fx = goodFixture();
    fx.collaborators = { status: 403, body: { message: `bad credentials ${GH}` } };
    fx.extra[`/repos/${REPO}/branches/main/protection`] = { status: 500, body: { message: GH } };
    const r = await run((out) => [REPO, "--out", out, "--agent", "coder-agent"], { fx, gh: async () => GH });
    expect(r.ghHosts).toEqual(["github.com"]);
    expect(Object.keys(r.files)).toHaveLength(4);
    expect(r.stdout).not.toContain(GH);
    expect(r.stderr).not.toContain(GH);
    for (const [name, body] of Object.entries(r.files)) expect(body.toString("utf8"), name).not.toContain(GH);

    let stderr = "";
    const code = await main([REPO, "--out", r.out], {
      env: {},
      fetch: async () => {
        throw new Error(`connect failed with token ${GH}`);
      },
      stdout: () => {},
      stderr: (s) => (stderr += s),
      ghToken: async () => GH,
    });
    expect(stderr).not.toContain(GH);
    expect(code).not.toBe(0);
  });

  describe("the Action never reaches gh", () => {
    const actionEnv = () => {
      const dir = mkdtempSync(join(tmpdir(), "darz-action-"));
      return { INPUT_REPOSITORY: REPO, INPUT_TOKEN: "", "INPUT_OUT-DIR": join(dir, "out") };
    };
    const spy = () => {
      const hosts: string[] = [];
      return {
        hosts,
        ghToken: async (h: string) => {
          hosts.push(h);
          return "gho_from_gh";
        },
      };
    };

    it("runAction hands the CLI no gh resolver, even when its caller has one", async () => {
      const { runAction } = await import("../src/action.js");
      const s = spy();
      let stderr = "";
      const io = { env: actionEnv(), fetch: fixtureFetch(goodFixture()).fetch, stdout: () => {}, stderr: (x: string) => (stderr += x), ghToken: s.ghToken };
      await runAction(io);
      expect(s.hosts).toEqual([]);
      expect(stderr).not.toMatch(/gh auth token/);
    });

    it("the Action's arguments name --token-env, so step 1 stops there even with a gh resolver", async () => {
      const { inputsToRun } = await import("../src/action.js");
      const s = spy();
      const a = inputsToRun(actionEnv());
      expect(a.argv).toContain("--token-env");
      await main(a.argv, { env: a.env, fetch: fixtureFetch(goodFixture()).fetch, stdout: () => {}, stderr: () => {}, ghToken: s.ghToken });
      expect(s.hosts).toEqual([]);
    });
  });
});
