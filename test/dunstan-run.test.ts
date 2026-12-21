// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// darz claim runs the `dunstan` program found on PATH. Darz never imports Dunstan
// (AGPL-3.0-only): these tests put a stand-in `dunstan` on PATH, run `darz claim` through main
// with the real spawnDunstan, and check that the arguments arrive byte for byte, the exit code
// comes back, a token reaches the program in its environment and never in its arguments, and a
// missing program gives the install line. The win32 cases lay out what an npm install writes on
// Windows (dunstan.cmd and the package's script) and pass platform "win32", so they run on every
// platform; test/dunstan-windows.test.ts runs the published Dunstan on the Windows CI job.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { main } from "../src/cli.js";
import { spawnDunstan } from "../src/dunstan.js";

const isWindows = process.platform === "win32";
const SENTINEL = "ghp_DARZ_SENTINEL_TOKEN_must_never_appear_0123456789";

// Characters a shell or cmd.exe would act on if an argument ever reached one.
const hostileArgs = [
  "example-org/example-repo",
  "--report",
  'C:\\Claim files\\report & co ^ 100% "q" \'x\' (1).json',
  "%PATH%",
  "!PATHEXT!",
  "$HOME",
  "`id`",
  "a|b<c>d;e",
  'tail\\"quote',
  "trailing\\",
  "",
  "x y",
];

// A stand-in dunstan that records its arguments (NUL-separated, so an empty argument and a
// newline inside one both show) and the GITHUB_TOKEN it was given, then exits with `exit`.
function stubOnPath(body: string): { dir: string; argsFile: string; tokenFile: string } {
  const dir = mkdtempSync(join(tmpdir(), "darz-dunstan-"));
  const argsFile = join(dir, "args.bin");
  const tokenFile = join(dir, "token.txt");
  const script = join(dir, "dunstan");
  writeFileSync(
    script,
    `#!/bin/sh\nfor a in "$@"; do printf '%s\\0' "$a"; done > "${argsFile}"\nprintf '%s' "\${GITHUB_TOKEN-<unset>}" > "${tokenFile}"\n${body}\n`,
  );
  chmodSync(script, 0o755);
  return { dir, argsFile, tokenFile };
}

const readArgs = (file: string) => {
  const parts = readFileSync(file, "utf8").split("\0");
  parts.pop();
  return parts;
};

async function claim(
  argv: string[],
  env: Record<string, string | undefined>,
  gh: string | undefined = undefined,
): Promise<{ code: number; stdout: string; stderr: string; ghHosts: string[] }> {
  let stdout = "";
  let stderr = "";
  const ghHosts: string[] = [];
  const code = await main(["claim", ...argv], {
    env,
    fetch: async () => {
      throw new Error("darz claim must not read GitHub itself");
    },
    stdout: (s) => (stdout += s),
    stderr: (s) => (stderr += s),
    ghToken: async (host) => (ghHosts.push(host), gh),
    runDunstan: (args, childEnv) => spawnDunstan(args, childEnv, "ignore"),
  });
  return { code, stdout, stderr, ghHosts };
}

describe.skipIf(isWindows)("darz claim against a stand-in dunstan on PATH", () => {
  for (const exit of [0, 1, 2, 3]) {
    it(`runs dunstan check with the arguments byte for byte and exits with its code ${exit}`, async () => {
      const { dir, argsFile } = stubOnPath(`exit ${exit}`);
      const r = await claim(hostileArgs, { PATH: dir, GITHUB_TOKEN: SENTINEL });
      expect(r.code).toBe(exit);
      expect(readArgs(argsFile)).toEqual(["check", ...hostileArgs]);
      expect(r.stdout).toBe("");
      expect(r.stderr).toBe("");
    });
  }

  it("a run ended by a signal exits 70", async () => {
    const { dir } = stubOnPath("kill -TERM $$");
    expect((await claim(["o/r"], { PATH: dir })).code).toBe(70);
  });

  it("with GITHUB_TOKEN unset, the gh sign-in token reaches dunstan in its environment and in no argument", async () => {
    const { dir, argsFile, tokenFile } = stubOnPath("exit 0");
    const r = await claim(["o/r", "--pr", "7"], { PATH: dir }, SENTINEL);
    expect(r.code).toBe(0);
    expect(r.ghHosts).toEqual(["github.com"]);
    expect(readFileSync(tokenFile, "utf8")).toBe(SENTINEL);
    expect(readArgs(argsFile)).toEqual(["check", "o/r", "--pr", "7"]);
    expect(readFileSync(argsFile, "utf8")).not.toContain(SENTINEL);
    expect(r.stdout + r.stderr).not.toContain(SENTINEL);
  });

  it("with GITHUB_TOKEN set, dunstan reads that one and gh is not asked", async () => {
    const { dir, tokenFile } = stubOnPath("exit 0");
    const r = await claim(["o/r"], { PATH: dir, GITHUB_TOKEN: SENTINEL }, "gho_other");
    expect(r.code).toBe(0);
    expect(r.ghHosts).toEqual([]);
    expect(readFileSync(tokenFile, "utf8")).toBe(SENTINEL);
  });

  it("with no token anywhere, dunstan runs with GITHUB_TOKEN unset", async () => {
    const { dir, tokenFile } = stubOnPath("exit 2");
    expect((await claim(["o/r"], { PATH: dir })).code).toBe(2);
    expect(readFileSync(tokenFile, "utf8")).toBe("<unset>");
  });

  it("with no dunstan on PATH, prints the install line and exits 64", async () => {
    const empty = mkdtempSync(join(tmpdir(), "darz-nodunstan-"));
    const r = await claim(["o/r"], { PATH: empty }, SENTINEL);
    expect(r.code).toBe(64);
    expect(r.stdout).toBe("");
    expect(r.stderr).toMatch(/^darz claim: .*dunstan check.*AGPL-3\.0-only.*npm install --global dunstan.*\n$/);
    expect(r.stderr).not.toContain(SENTINEL);
  });

  it("--help prints the usage and runs nothing", async () => {
    const { dir, argsFile } = stubOnPath("exit 0");
    const r = await claim(["--help"], { PATH: dir });
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/^Usage: darz claim /);
    expect(existsSync(argsFile)).toBe(false);
  });

  it("no arguments is a usage error and runs nothing", async () => {
    const { dir, argsFile } = stubOnPath("exit 0");
    const r = await claim([], { PATH: dir });
    expect(r.code).toBe(64);
    expect(r.stderr).toMatch(/Usage: darz claim /);
    expect(existsSync(argsFile)).toBe(false);
  });
});

// What `npm install --global dunstan` writes on Windows: dunstan.cmd (cmd-shim), the
// extensionless sh shim, and the package's script, here a stand-in that records its arguments and
// GITHUB_TOKEN as JSON and exits with `exit`.
function npmInstallOnPath(exit: number): { dir: string; argsFile: string; shFile: string } {
  const dir = mkdtempSync(join(tmpdir(), "darz-dunstan-win-"));
  const argsFile = join(dir, "args.json");
  const shFile = join(dir, "sh-ran.txt");
  const rel = ["node_modules", "dunstan", "dist", "cli.js"];
  const script = join(dir, ...rel);
  mkdirSync(dirname(script), { recursive: true });
  writeFileSync(
    script,
    `require("node:fs").writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify({ args: process.argv.slice(2), token: process.env.GITHUB_TOKEN ?? null }));\nprocess.exit(${exit});\n`,
  );
  writeFileSync(join(dirname(script), "..", "package.json"), '{"name":"dunstan","type":"commonjs"}\n');
  writeFileSync(
    join(dir, "dunstan.cmd"),
    [
      "@ECHO off",
      "GOTO start",
      ":find_dp0",
      "SET dp0=%~dp0",
      "EXIT /b",
      ":start",
      "SETLOCAL",
      "CALL :find_dp0",
      "",
      'IF EXIST "%dp0%\\node.exe" (',
      '  SET "_prog=%dp0%\\node.exe"',
      ") ELSE (",
      '  SET "_prog=node"',
      "  SET PATHEXT=%PATHEXT:;.JS;=;%",
      ")",
      "",
      `endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\${rel.join("\\")}" %*`,
      "",
    ].join("\r\n"),
  );
  const sh = join(dir, "dunstan");
  writeFileSync(sh, `#!/bin/sh\necho ran > "${shFile}"\nexit 99\n`);
  chmodSync(sh, 0o755);
  return { dir, argsFile, shFile };
}

describe("spawnDunstan on win32 (an npm-installed dunstan.cmd)", () => {
  for (const exit of [0, 1, 2, 3]) {
    it(`runs the shim's script with the arguments byte for byte and returns its exit code ${exit}`, async () => {
      const { dir, argsFile, shFile } = npmInstallOnPath(exit);
      const args = ["check", ...hostileArgs];
      expect(await spawnDunstan(args, { Path: dir, GITHUB_TOKEN: SENTINEL }, "ignore", "win32")).toBe(exit);
      expect(JSON.parse(readFileSync(argsFile, "utf8"))).toEqual({ args, token: SENTINEL });
      expect(() => readFileSync(shFile)).toThrow();
    });
  }

  it("returns undefined when no dunstan is on PATH", async () => {
    const empty = mkdtempSync(join(tmpdir(), "darz-nodunstan-"));
    expect(await spawnDunstan(["check"], { PATH: empty }, "ignore", "win32")).toBeUndefined();
  });

  it("does not run a dunstan.cmd it cannot read as an npm shim, and returns 70", async () => {
    const dir = mkdtempSync(join(tmpdir(), "darz-dunstan-other-"));
    writeFileSync(join(dir, "dunstan.cmd"), "@echo off\r\necho %*\r\n");
    expect(await spawnDunstan(["check"], { PATH: dir }, "ignore", "win32")).toBe(70);
  });
});
