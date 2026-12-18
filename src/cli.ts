// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { type Assessment, DEFAULT_MERGES, assess, parseRepo } from "./assess.js";
import { EXIT, EXIT_MEANING } from "./exit.js";
import type { FetchLike } from "./github/client.js";
import { DEFAULT_API_URL } from "./github/client.js";
import { parseAppFlag } from "./github/snapshot.js";
import { identityName } from "./identities.js";
import { buildRecord, serializeRecord } from "./record.js";
import { STATEMENT_FILE, buildStatement, serializeStatement } from "./intoto.js";
import { buildSarif } from "./sarif.js";
import { TOOL_NAME, TOOL_VERSION } from "./version.js";

export interface CliIo {
  env: Record<string, string | undefined>;
  fetch: FetchLike;
  stdout: (s: string) => void;
  stderr: (s: string) => void;
  now?: () => Date;
  /**
   * The token the gh CLI is signed in with for a host, or undefined. Asked only
   * when no --token-env was given and GITHUB_TOKEN is unset or empty. bin.ts
   * wires the real one (src/gh-token.ts); the Action passes none.
   */
  ghToken?: (host: string) => Promise<string | undefined>;
  /**
   * Runs Cejel's `cejel` program with these arguments and resolves to its exit code, or to
   * undefined when it is not installed. bin.ts wires the real one (src/cejel.ts). Darz never
   * imports Cejel (AGPL-3.0-only).
   */
  runCejel?: (args: string[]) => Promise<number | undefined>;
}

export const HELP = `Usage: darz <command> [options]

Darz is three checks under one command.

Commands:
  gate     the gate check: whether a repository's gate holds against AI coding
           agents, read from its settings and files (GET requests only)
  claim    planned: the claim check, which will compare a coding agent's
           completion report with the repository's record
  attest   the release certificate: runs Cejel's cejel attest, a separate
           program you install yourself (@cejel/cejel, AGPL-3.0-only)

darz <owner>/<repo>, with no command, runs the gate check, as before.

  --version              print the version
  --help                 print this help

Run darz gate --help for the gate check's options.
`;

const PLANNED_CLAIM =
  "darz claim: the claim check, which will compare a coding agent's completion report with the repository's record, is not in this version; the README has more.\n";

export const ATTEST_USAGE = `Usage: darz attest <owner>/<repo> --release <tag|sha> --gate <file> --out <dir> [options]

darz attest runs Cejel's release certificate command, cejel attest, with the same
arguments, and exits with its code: 0 holds, 1 failed, 2 not known, 64 usage.
Cejel builds the release record from the gate record and the claim records and
renders the certificate. Run cejel attest --help for its options.

Cejel is a separate program under AGPL-3.0-only. Darz does not bundle it:
install it yourself with npm install --global @cejel/cejel
`;

const CEJEL_NOT_INSTALLED =
  "darz attest: runs Cejel's cejel attest, which is not installed. Cejel is a separate program (AGPL-3.0-only); install it with npm install --global @cejel/cejel, then run darz attest again.\n";

export const GATE_USAGE = `Usage: darz gate <owner>/<repo> [options]

darz <owner>/<repo> [options], with no command, still works and runs the same check.

Reads a GitHub repository's settings and files (GET requests only) and reports,
per check, pass, fail or unverifiable.

Token: --token-env <name> if given (that variable only); else GITHUB_TOKEN;
else the gh CLI's sign-in (gh auth token); else none, which GitHub limits to
60 reads an hour.

Options:
  --agent <login>        an agent's user login (repeatable)
  --agent-app <slug>     an agent's GitHub App slug, or slug=id (repeatable)
  --gate <glob>          an extra gate-file pattern (repeatable)
  --merges <n>           merged pull requests to read for check 6 (default ${DEFAULT_MERGES})
  --out <dir>            output directory (default ./darz-out)
  --api-url <url>        API base URL (default ${DEFAULT_API_URL})
  --token-env <name>     the only environment variable to read the token from
                         (default: GITHUB_TOKEN, then gh auth token)
  --ref <sha>            the commit check 7 runs lessons over (default: the default
                         branch's head); lessons are always read from the head
  --graphql-ruleset-roles[=true|false]
                         also read ruleset bypass role names with GitHub's GraphQL API
                         (POST, compiled read-only queries; off by default)
  --version              print the version
  --help                 print this help

Exit codes: 0 every check passed; 1 a check failed; 2 none failed but one is
unverifiable, or GitHub refused the repository read for rate limiting; 3 the
repository could not be read; 64 usage error.
`;

interface Parsed {
  repo: string;
  agents: string[];
  agentApps: string[];
  gates: string[];
  merges: number;
  out: string;
  apiUrl: string;
  tokenEnv: string;
  /** Whether --token-env was given: then that variable is the only source. */
  tokenEnvGiven: boolean;
  graphqlRulesetRoles: boolean;
  ref: string | null;
}

class UsageError extends Error {}

const VALUE_FLAGS = new Set(["--agent", "--agent-app", "--gate", "--merges", "--out", "--api-url", "--token-env", "--ref"]);

function parseArgs(argv: string[]): Parsed | "help" | "version" {
  const p: Parsed = {
    repo: "",
    agents: [],
    agentApps: [],
    gates: [],
    merges: DEFAULT_MERGES,
    out: "darz-out",
    apiUrl: DEFAULT_API_URL,
    tokenEnv: "GITHUB_TOKEN",
    tokenEnvGiven: false,
    graphqlRulesetRoles: false,
    ref: null,
  };
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i] as string;
    let value: string | undefined;
    if (arg === "--help" || arg === "-h") return "help";
    if (arg === "--version") return "version";
    if (arg.startsWith("--") && arg.includes("=")) {
      value = arg.slice(arg.indexOf("=") + 1);
      arg = arg.slice(0, arg.indexOf("="));
    }
    if (arg === "--graphql-ruleset-roles") {
      // A switch: bare, or =true / =false like the other --flag=value forms.
      const v = value?.toLowerCase();
      if (v !== undefined && v !== "true" && v !== "false") {
        throw new UsageError(`--graphql-ruleset-roles takes no value, or =true or =false, not "${value}"`);
      }
      p.graphqlRulesetRoles = v !== "false";
      continue;
    }
    if (!arg.startsWith("-")) {
      positional.push(arg);
      continue;
    }
    if (!VALUE_FLAGS.has(arg)) throw new UsageError(`unknown option ${arg}`);
    if (value === undefined) value = argv[++i];
    // Checked for both `--flag value` and `--flag=value`: an empty `--agent=` from an
    // unset variable must not become an identity with an empty login.
    if (value === undefined || value.length === 0) throw new UsageError(`${arg} needs a value`);
    switch (arg) {
      case "--agent":
        p.agents.push(value);
        break;
      case "--agent-app":
        if (!parseAppFlag(value)) throw new UsageError(`--agent-app must be a slug or slug=id, not "${value}"`);
        p.agentApps.push(value);
        break;
      case "--gate":
        p.gates.push(value);
        break;
      case "--merges": {
        if (!/^[0-9]+$/.test(value)) throw new UsageError("--merges must be a whole number");
        const n = Number(value);
        if (n < 1 || n > 1000) throw new UsageError("--merges must be between 1 and 1000");
        p.merges = n;
        break;
      }
      case "--out":
        p.out = value;
        break;
      case "--api-url":
        p.apiUrl = checkApiUrl(value);
        break;
      case "--ref":
        if (!/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(value)) throw new UsageError("--ref must be a full commit SHA: 40 or 64 lower-case hex characters");
        p.ref = value;
        break;
      case "--token-env":
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) throw new UsageError("--token-env must name an environment variable");
        p.tokenEnv = value;
        p.tokenEnvGiven = true;
        break;
    }
  }
  if (positional.length !== 1) throw new UsageError("give exactly one <owner>/<repo>");
  p.repo = positional[0] as string;
  if (!parseRepo(p.repo)) throw new UsageError(`not an <owner>/<repo>: ${p.repo}`);
  return p;
}

function checkApiUrl(value: string): string {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new UsageError("--api-url is not a URL");
  }
  if (u.protocol !== "https:") throw new UsageError("--api-url must use https");
  if (u.username || u.password) throw new UsageError("--api-url must not carry credentials; use --token-env");
  if (u.search || u.hash) throw new UsageError("--api-url must not have a query or fragment");
  return `${u.origin}${u.pathname}`.replace(/\/+$/, "");
}

/**
 * The host the gh CLI keeps a sign-in for, given the API URL: github.com for
 * api.github.com, <tenant>.ghe.com for GHE.com's api.<tenant>.ghe.com, and
 * otherwise the API URL's own host (GitHub Enterprise Server).
 */
export function ghHost(apiUrl: string): string {
  const host = new URL(apiUrl).host.toLowerCase();
  if (host === "api.github.com") return "github.com";
  const tenant = /^api\.([a-z0-9-]+\.ghe\.com)$/.exec(host);
  return tenant ? (tenant[1] as string) : host;
}

interface ResolvedToken {
  token: string;
  /** Where it came from, for the one stderr line. Never the token. */
  source: string;
}

const nonEmpty = (v: string | undefined): string | undefined => (v !== undefined && v.length > 0 ? v : undefined);

/**
 * First match wins: the variable --token-env names (and nothing else when it
 * is given), then GITHUB_TOKEN, then the gh CLI's sign-in for the API host.
 */
async function resolveToken(a: Parsed, io: CliIo): Promise<ResolvedToken | undefined> {
  if (a.tokenEnvGiven) {
    const t = nonEmpty(io.env[a.tokenEnv]);
    return t ? { token: t, source: a.tokenEnv } : undefined;
  }
  const t = nonEmpty(io.env.GITHUB_TOKEN);
  if (t) return { token: t, source: "GITHUB_TOKEN" };
  if (!io.ghToken) return undefined;
  const host = ghHost(a.apiUrl);
  let g: string | undefined;
  try {
    g = (await io.ghToken(host))?.trim();
  } catch {
    g = undefined;
  }
  return g && !/\s/.test(g) ? { token: g, source: `gh auth token (${host})` } : undefined;
}

const UNAUTHENTICATED = "unauthenticated reads are limited to 60 an hour, fewer than one full run needs, so most settings will be unverifiable";

class TokenLeak extends Error {}

/**
 * When to retry, from the latest refused response's own headers, as sent; a
 * numeric x-ratelimit-reset (epoch seconds) is also given as a UTC time.
 */
function retryWhen(a: Assessment): string {
  const r = a.rateLimitRetry;
  const parts: string[] = [];
  if (r?.retryAfter !== undefined) parts.push(`retry-after: ${r.retryAfter}`);
  if (r?.rateLimitReset !== undefined) {
    const n = Number(r.rateLimitReset);
    const when = /^[0-9]+$/.test(r.rateLimitReset) && Number.isSafeInteger(n) ? `, ${new Date(n * 1000).toISOString()}` : "";
    parts.push(`x-ratelimit-reset: ${r.rateLimitReset}${when}`);
  }
  return parts.length > 0 ? `GitHub said when to retry (${parts.join("; ")})` : "GitHub sent no retry-after or x-ratelimit-reset header";
}

/** One stderr line when any read was refused for rate limiting; the record format does not change. */
function rateLimitLines(a: Assessment): string[] {
  const n = a.rateLimitedReads ?? 0;
  if (n === 0) return [];
  const which = a.repositoryRateLimited
    ? "the repository read itself was refused, so every check is unverifiable (exit 2), not an unreadable repository"
    : "the checks that needed them carry the reason rate_limited";
  return [
    `darz: GitHub refused ${n === 1 ? "1 read" : `${n} reads`} for rate limiting; ${which}. ${retryWhen(a)}. ` +
      "Run again later: checking GET /rate_limit first does not prove the API will answer.\n",
  ];
}

export async function main(argv: string[], io: CliIo): Promise<number> {
  let token: string | undefined;
  const guard = (s: string): string => {
    if (token && s.includes(token)) throw new TokenLeak();
    return s;
  };
  const out = (s: string) => io.stdout(guard(s));
  const err = (s: string) => io.stderr(guard(s));

  // A command, if any, is the first argument. With none, the arguments are the
  // gate check's, so `darz <owner>/<repo>` runs exactly what `darz gate` runs.
  const command = argv[0];
  if (command === "claim") {
    io.stderr(PLANNED_CLAIM);
    return EXIT.usage;
  }
  if (command === "attest") {
    const rest = argv.slice(1);
    if (rest.includes("--help") || rest.includes("-h")) {
      io.stdout(ATTEST_USAGE);
      return 0;
    }
    if (rest.length === 0) {
      io.stderr(`darz attest: give the release to certify\n\n${ATTEST_USAGE}`);
      return EXIT.usage;
    }
    const code = io.runCejel ? await io.runCejel(["attest", ...rest]) : undefined;
    if (code === undefined) {
      io.stderr(CEJEL_NOT_INSTALLED);
      return EXIT.usage;
    }
    return code;
  }
  const gate = command === "gate";
  if (!gate && argv.length === 0) {
    io.stderr(`darz: give a command, or an <owner>/<repo> for the gate check\n\n${HELP}`);
    return EXIT.usage;
  }

  let args: ReturnType<typeof parseArgs>;
  try {
    args = parseArgs(gate ? argv.slice(1) : argv);
  } catch (e) {
    if (e instanceof UsageError) {
      io.stderr(`darz: ${e.message}\n\n${GATE_USAGE}`);
      return EXIT.usage;
    }
    throw e;
  }
  if (args === "help") {
    io.stdout(gate ? GATE_USAGE : HELP);
    return 0;
  }
  if (args === "version") {
    io.stdout(`${TOOL_NAME} ${TOOL_VERSION}\n`);
    return 0;
  }
  const a = args;
  const resolved = await resolveToken(a, io);
  token = resolved?.token;

  try {
    if (resolved) err(`darz: token: ${resolved.source}\n`);
    else if (a.tokenEnvGiven) err(`darz: no token in ${a.tokenEnv}; reading without authentication: ${UNAUTHENTICATED}\n`);
    else {
      err(
        `darz: no token: GITHUB_TOKEN is not set and the gh CLI gave none; reading without authentication: ${UNAUTHENTICATED}. ` +
          "Set GITHUB_TOKEN, or sign in with gh auth login.\n",
      );
    }
    const assessment = await assess({
      repo: a.repo,
      fetch: io.fetch,
      apiUrl: a.apiUrl,
      ...(token ? { token } : {}),
      agents: a.agents,
      agentApps: a.agentApps,
      gates: a.gates,
      merges: a.merges,
      graphqlRulesetRoles: a.graphqlRulesetRoles,
      ...(a.ref !== null ? { ref: a.ref } : {}),
      ...(io.now ? { now: io.now } : {}),
    });
    for (const line of rateLimitLines(assessment)) err(line);
    const record = buildRecord(assessment, {
      agents: a.agents,
      agentApps: a.agentApps,
      gates: a.gates,
      merges: a.merges,
      graphqlRulesetRoles: a.graphqlRulesetRoles,
      ref: a.ref,
    });
    const { bytes, sha256 } = serializeRecord(record);
    guard(bytes.toString("utf8"));
    const statementBytes = serializeStatement(buildStatement(record, sha256));
    guard(statementBytes.toString("utf8"));
    const sarifText = guard(`${JSON.stringify(buildSarif(assessment), null, 2)}\n`);

    const dir = resolve(a.out);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "darz-record.json"), bytes);
    writeFileSync(join(dir, "darz-record.json.sha256"), `${sha256}  darz-record.json\n`);
    writeFileSync(join(dir, STATEMENT_FILE), statementBytes);
    writeFileSync(join(dir, "darz.sarif"), sarifText);

    const head = assessment.commitSha
      ? `${assessment.defaultBranch} @ ${assessment.commitSha.slice(0, 12)}`
      : (assessment.defaultBranch ?? "default branch unread");
    const lessonsAt =
      assessment.ref && assessment.ref !== assessment.commitSha ? `  lessons run at ${assessment.ref.slice(0, 12)}` : "";
    out(`${TOOL_NAME} ${TOOL_VERSION}  ${assessment.repository}  ${head}${lessonsAt}  read ${assessment.readAt}\n`);
    const width = Math.max(...assessment.checks.map((c) => c.id.length));
    for (const c of assessment.checks) {
      const why = c.reasons.map((r) => r.code).join(", ");
      out(`  ${c.status.padEnd(12)}  ${why ? `${c.id.padEnd(width)}  ${why}` : c.id}\n`);
    }
    const ids = assessment.identities;
    out(
      `agent identities: ${ids.length === 0 ? "none" : ids.map((i) => `${identityName(i)} (${i.source})`).join(", ")}\n`,
    );
    out(`record  ${join(a.out, "darz-record.json")}  sha256 ${sha256}\n`);
    out(`in-toto ${join(a.out, STATEMENT_FILE)}  unsigned Statement, predicate the record\n`);
    out(`sarif   ${join(a.out, "darz.sarif")}\n`);
    out(`exit ${record.exitCode}: ${EXIT_MEANING[record.exitCode]}\n`);
    return record.exitCode;
  } catch (e) {
    if (e instanceof TokenLeak) {
      io.stderr("darz: internal error: an output would have contained the token; stopped\n");
      return EXIT.internal;
    }
    const msg = e instanceof Error ? e.message : String(e);
    io.stderr(`darz: internal error: ${token ? msg.split(token).join("[redacted]") : msg}\n`);
    return EXIT.internal;
  }
}
