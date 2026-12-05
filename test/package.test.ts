// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// The npm package: what it holds, the fields npm needs to publish it with
// provenance, one version everywhere a release names it, and the workflow
// that publishes it.

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { TOOL_VERSION } from "../src/version.js";
import { root } from "./helpers/tree.js";

const read = (p: string) => readFileSync(join(root, p), "utf8");
const pkg = JSON.parse(read("package.json"));

// What a published tarball may hold: the built tool, its record and lesson
// schemas, and the files npm always adds.
const ALLOWED = (f: string) => ["package.json", "README.md", "LICENSE"].includes(f) || /^(?:dist|schema)\/./.test(f);

describe("the package tarball", () => {
  const dir = mkdtempSync(join(tmpdir(), "darz-pack-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  // pnpm's pack, into a temporary directory, then the tarball's own listing.
  execFileSync("pnpm", ["pack", "--pack-destination", dir], { cwd: root, stdio: "ignore" });
  const tarballs = readdirSync(dir).filter((f) => f.endsWith(".tgz"));
  const packed = execFileSync("tar", ["-tzf", join(dir, tarballs[0] ?? "missing.tgz")], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean)
    .map((f) => f.replace(/^package\//, ""))
    .sort();

  it("is one tarball named for the package and version", () => {
    expect(tarballs).toEqual([`barglabs-darz-${pkg.version}.tgz`]);
  });
  it("holds only the built tool, the schemas, the README, the licence and package.json", () => {
    expect(packed.filter((f) => !ALLOWED(f))).toEqual([]);
  });
  it("holds the CLI, the version module and every schema", () => {
    expect(packed).toContain("dist/bin.js");
    expect(packed).toContain("dist/version.js");
    expect(packed).toContain("package.json");
    expect(packed).toContain("README.md");
    expect(packed).toContain("LICENSE");
    const schemas = readdirSync(join(root, "schema")).map((f) => `schema/${f}`);
    expect(schemas.length).toBeGreaterThan(0);
    for (const s of schemas) expect(packed).toContain(s);
  });
  // The release workflow publishes with npm, so npm's own file list must be the same.
  it("npm would pack the same files", () => {
    const [npmPack] = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json"], { cwd: root, encoding: "utf8" }));
    expect(npmPack.files.map((f: { path: string }) => f.path).sort()).toEqual(packed);
  });
});

describe("package.json", () => {
  it("is publishable to npm with provenance, from the public repository", () => {
    // npm refuses the unscoped name darz as too similar to existing packages;
    // the scope is the studio's npm organisation. The command is still darz.
    expect(pkg.name).toBe("@barglabs/darz");
    expect(pkg.private).toBeUndefined();
    expect(pkg.repository).toEqual({ type: "git", url: "git+https://github.com/BargLabs/darz.git" });
    expect(pkg.homepage).toBe("https://github.com/BargLabs/darz#readme");
    expect(pkg.bugs).toEqual({ url: "https://github.com/BargLabs/darz/issues" });
    expect(pkg.publishConfig).toEqual({ access: "public", provenance: true });
    expect(Array.isArray(pkg.keywords) && pkg.keywords.length > 0).toBe(true);
  });
  it("ships dist and schema, runs as darz, and has no runtime dependencies", () => {
    expect(pkg.files).toEqual(["dist", "schema"]);
    expect(pkg.bin).toEqual({ darz: "dist/bin.js" });
    expect(pkg.dependencies).toBeUndefined();
  });
});

describe("one version everywhere", () => {
  it("package.json, src/version.ts and dist/version.js agree", () => {
    const built = /export const TOOL_VERSION = "([^"]+)";/.exec(read("dist/version.js"))?.[1];
    expect(TOOL_VERSION).toBe(pkg.version);
    expect(built).toBe(pkg.version);
  });
  it("the README's status line and every package pin name that version", () => {
    const readme = read("README.md");
    expect(readme).toContain(`**Status: v${pkg.version},`);
    const pins = [...readme.matchAll(/(\S*)\bdarz@(\d+\.\d+\.\d+)\b/g)];
    expect(pins.length).toBeGreaterThan(0);
    expect(pins.filter((m) => m[1] !== "@barglabs/").map((m) => m[0])).toEqual([]);
    expect(new Set(pins.map((m) => m[2]))).toEqual(new Set([pkg.version]));
  });
});

describe("the release workflow", () => {
  const path = ".github/workflows/release.yml";
  const wf = existsSync(join(root, path)) ? read(path) : "";
  it("exists", () => {
    expect(existsSync(join(root, path))).toBe(true);
  });
  it("runs on a version tag or by hand, and only in the public repository", () => {
    expect(wf).toMatch(/^on:\n {2}push:\n {4}tags: \['v\*'\]\n {2}workflow_dispatch:$/m);
    expect(wf).toMatch(/^ {4}if: github\.repository == 'BargLabs\/darz'$/m);
  });
  it("publishes from the release environment with an OIDC token and read-only contents", () => {
    expect(wf).toMatch(/^permissions:\n {2}contents: read$/m);
    expect(wf).toMatch(/^ {4}environment: release$/m);
    expect(wf).toMatch(/^ {4}permissions:\n {6}contents: read\n {6}id-token: write$/m);
    expect(wf).not.toMatch(/contents: write/);
  });
  it("refuses a tag that is not the version, and a dist that is not the build", () => {
    expect(wf).toContain('test "$GITHUB_REF_NAME" = "v$version"');
    expect(wf).toContain("git status --porcelain -- dist");
    expect(wf).toContain("dist/version.js");
  });
  it("publishes with provenance and public access, and skips a version npm already serves with this tarball", () => {
    expect(wf).toContain("npm publish --provenance --access public");
    expect(wf).toContain("dist.integrity");
  });
  it("looks the package up on npm by the name in package.json", () => {
    expect(wf).toContain(`name=$(node -p 'require("./package.json").name')`);
    expect(wf).not.toMatch(/npm view "darz@/);
    expect(wf).toContain('npm view "$name@$version" dist.integrity');
    expect(wf).toContain('npm view "$NAME@$VERSION" dist.integrity');
  });
  it("uses the first-publish token only when one is stored, and strips npm's token line otherwise", () => {
    expect(wf).toContain("STORED_TOKEN: ${{ secrets.NPM_TOKEN }}");
    expect(wf).toMatch(/if \[ -z "\$STORED_TOKEN" \]; then\n\s+for config in "\$npmrc" \.npmrc; do/);
    expect(wf).toContain('NODE_AUTH_TOKEN="$STORED_TOKEN" npm publish --provenance --access public');
  });
  it("never publishes without provenance", () => {
    const publishes = [...wf.matchAll(/\bnpm publish\b.*$/gm)].map((m) => m[0]);
    expect(publishes.length).toBeGreaterThan(0);
    expect(publishes.filter((p) => !p.endsWith("npm publish --provenance --access public"))).toEqual([]);
  });
});
