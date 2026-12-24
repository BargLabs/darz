// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { REASONS } from "../src/checks/reasons.js";
import { CHECK_IDS } from "../src/checks/types.js";
import { TOOL_VERSION } from "../src/version.js";
import { repoFiles } from "./helpers/tree.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (p: string) => readFileSync(join(root, p), "utf8");

// Every action reference in `text`, and the ones not pinned to a full commit
// SHA. `allow` names references that may stay unpinned, such as a placeholder.
function actionRefs(text: string): string[] {
  return [...text.matchAll(/\buses:\s*["']?([^\s"',}]+)/g)].map((m) => m[1] as string);
}
function unpinnedUses(text: string, allow: (ref: string) => boolean = () => false): string[] {
  return actionRefs(text).filter((u) => !allow(u) && !/^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(u));
}

describe("docs/checks.md", () => {
  const doc = read("docs/checks.md");
  it("documents every reason code the checks can give", () => {
    const missing = Object.keys(REASONS).filter((code) => !doc.includes(`\`${code}\``));
    expect(missing).toEqual([]);
  });
  it("has a section per check", () => {
    for (const id of CHECK_IDS) expect(doc).toContain(`## ${CHECK_IDS.indexOf(id) + 1}. \`${id}\``);
  });
});

describe("README", () => {
  const readme = read("README.md");
  it("pins every action in its workflow examples to a full commit SHA", () => {
    expect(actionRefs(readme).length).toBeGreaterThan(0);
    expect(unpinnedUses(readme, (u) => u.startsWith("BargLabs/darz@<full"))).toEqual([]);
  });
  it("names the release of every SHA-pinned action in a version comment", () => {
    const pinned = [...readme.matchAll(/^.*\buses:\s*[\w.-]+\/[\w./-]+@[0-9a-f]{40}\b.*$/gm)].map((m) => m[0]);
    expect(pinned.length).toBeGreaterThan(0);
    expect(pinned.filter((line) => !/@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(line))).toEqual([]);
  });

  it("documents the exit codes", () => {
    for (const code of ["`0`", "`1`", "`2`", "`3`"]) expect(readme).toContain(code);
  });
  it("says what unverifiable means and that some settings need administration read", () => {
    expect(readme).toMatch(/unverifiable/);
    expect(readme).toMatch(/administration/);
  });
  it("tells a reader without administration access that checks 1 to 5 may be unverifiable", () => {
    expect(readme).toContain("On a public repository you do not administer, expect checks 1 to 5 to be `unverifiable`");
  });
  it("names the three commands, all available, and keeps the bare form", () => {
    expect(readme).toContain("Darz is three checks under one command");
    expect(readme).toMatch(/`darz gate`\*\*, is what this package does today/);
    expect(readme).toMatch(/`darz claim`\*\*, runs Dunstan's `dunstan check`/);
    expect(readme).not.toMatch(/`darz claim`\*\*, is planned/);
    expect(readme).not.toContain("In this version, `darz claim` prints what it will do");
    expect(readme).toMatch(/`darz attest`\*\*, runs Cejel's `cejel attest`/);
    expect(readme).toContain("AGPL-3.0-only");
    expect(readme).toContain("darz gate <owner>/<repo>");
    expect(readme).toMatch(/`darz <owner>\/<repo> \[options\]`, still works/);
  });
  it("gives darz claim a section: what it runs, the install, the token order and the exit codes", () => {
    const start = readme.indexOf("## The claim check: `darz claim`");
    expect(start).toBeGreaterThan(0);
    const section = readme.slice(start, readme.indexOf("\n## ", start + 1));
    expect(section).toContain("dunstan check");
    expect(section).toContain("npm install --global dunstan");
    expect(section).toContain("AGPL-3.0-only");
    expect(section).toContain("dunstan check --help");
    const order = ["`GITHUB_TOKEN`", "`gh auth token --hostname github.com`"].map((s) => section.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect(order[0]).toBeLessThan(order[1] as number);
    for (const code of ["`0`", "`1`", "`2`", "`3`", "`64`", "`70`"]) expect(section).toContain(code);
  });
  it("gives the token order, the rate limit, and that Darz never uses a gh token's write scopes", () => {
    const token = readme.slice(readme.indexOf("### Token"), readme.indexOf("| Option | Meaning |"));
    expect(token.length).toBeGreaterThan(0);
    const order = ["`--token-env <name>`", "`GITHUB_TOKEN`", "`gh auth token --hostname <host>`", "`gh auth login`"].map((s) => token.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    expect(token).toContain("60 an hour");
    expect(token).toMatch(/write scopes\. Darz never uses them/);
  });
  it("keeps the Built by Barg Labs line", () => {
    expect(readme).toContain("Built by [Barg Labs](https://barglabs.ai).");
  });
});

describe("package", () => {
  const pkg = JSON.parse(read("package.json"));
  // Published to npm from the public repository; test/package.test.ts holds the rest.
  it("is publishable, Apache-2.0, with no runtime dependencies", () => {
    expect(pkg.private).toBeUndefined();
    expect(pkg.license).toBe("Apache-2.0");
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([]);
    expect(pkg.version).toBe(TOOL_VERSION);
  });
  it("describes the three commands in one line and carries the attestation keyword", () => {
    expect(pkg.description).toMatch(/^Three checks under one command: darz gate, .*available now; darz claim, which runs Dunstan's dunstan check; darz attest, which runs Cejel's cejel attest\.$/);
    expect(pkg.keywords).toContain("attestation");
  });
  it("every source and test file carries an Apache-2.0 SPDX header", () => {
    const files = repoFiles().filter((f) => /^(?:src|test)\//.test(f) && f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    const without = files.filter((f) => !read(f).split("\n").slice(0, 3).includes("// SPDX-License-Identifier: Apache-2.0"));
    expect(without).toEqual([]);
  });
});

describe("action name", () => {
  it("action.yml and the README give the same Marketplace name", () => {
    const name = /^name:\s*(.+?)\s*$/m.exec(read("action.yml"))?.[1];
    expect(name).toBe("DARZ Gate Check");
    expect(read("README.md")).toContain(`listed on the Marketplace as **${name}**`);
  });
});

describe("workflows", () => {
  const workflows = repoFiles().filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(f));
  it("includes ci.yml", () => {
    expect(workflows).toContain(".github/workflows/ci.yml");
  });
  it.each(workflows)("%s pins every action by full commit SHA", (f) => {
    const text = read(f);
    expect(actionRefs(text).length).toBeGreaterThan(0);
    expect(unpinnedUses(text)).toEqual([]);
  });
});

describe("CI", () => {
  const ci = read(".github/workflows/ci.yml");
  it("reads contents only and has the job named test, then the windows job", () => {
    expect(ci).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(ci).toMatch(/^jobs:\n {2}test:$/m);
    const jobs = ci.slice(ci.indexOf("\njobs:\n"));
    expect([...jobs.matchAll(/^ {2}[a-z][\w-]*:$/gm)].map((m) => m[0].trim())).toEqual(["test:", "windows:"]);
  });

  // darz attest against the published Cejel, installed globally with npm on
  // Windows, where PATH holds npm's cejel.cmd shim.
  it("runs the cejel tests on Windows against a global npm install of Cejel", () => {
    const windows = ci.slice(ci.indexOf("\n  windows:\n"));
    expect(windows).toMatch(/^ {4}runs-on: windows-latest$/m);
    expect(windows).toMatch(/^ {8}run: npm install --global @cejel\/cejel@\d+\.\d+\.\d+$/m);
    expect(windows).toMatch(/^ {10}DARZ_REAL_CEJEL: "1"$/m);
    expect(windows).toMatch(/run: pnpm exec vitest run test\/cejel-run\.test\.ts test\/cejel-windows\.test\.ts$/m);
    for (const m of windows.matchAll(/^\s*- uses: (\S+)/gm)) expect(m[1]).toMatch(/@[0-9a-f]{40}$/);
  });

  // darz claim against the published Dunstan, installed globally with npm on Windows, no stub.
  it("runs darz claim on Windows against a global npm install of Dunstan 0.1.29", () => {
    const windows = ci.slice(ci.indexOf("\n  windows:\n"));
    expect(windows).toMatch(/^ {8}run: npm install --global dunstan@0\.1\.29$/m);
    expect(windows).toMatch(/^ {8}run: dunstan --version$/m);
    expect(windows).toMatch(/^ {8}run: node dist\/bin\.js claim --help$/m);
    expect(windows).toMatch(/node dist\/bin\.js claim --darz-no-such-option/);
    expect(windows).toMatch(/^ {10}DARZ_REAL_DUNSTAN: "1"$/m);
    expect(windows).toMatch(/run: pnpm exec vitest run test\/dunstan-run\.test\.ts test\/dunstan-windows\.test\.ts$/m);
  });

  // A matrix would report its legs as "test (22)" and "test (24)",
  // and a ruleset that requires the check "test" would never see it. So the
  // one job runs every Node version in sequence.
  const nodeVersions = [...ci.matchAll(/^\s*node-version:\s*"?(\d+)"?\s*$/gm)].map((m) => Number(m[1]));
  it("has no matrix, so the check stays named test", () => {
    expect(ci).not.toMatch(/^\s*(strategy|matrix):/m);
  });
  it("tests the lowest Node major that package.json's engines claims", () => {
    const engines = JSON.parse(read("package.json")).engines?.node as string;
    const floor = /^>=(\d+)(\.\d+){0,2}$/.exec(engines);
    expect(floor, `engines.node ${engines}`).not.toBeNull();
    expect(nodeVersions).toContain(Number(floor?.[1]));
    expect(read("README.md")).toContain(`You need Node ${floor?.[1]} or later`);
  });
  it("tests the Node major the Action runs on", () => {
    const using = /^ {2}using:\s*node(\d+)\s*$/m.exec(read("action.yml"));
    expect(using).not.toBeNull();
    expect(nodeVersions).toContain(Number(using?.[1]));
  });
});
