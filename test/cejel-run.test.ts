// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// spawnCejel runs the `cejel` program found on PATH. Darz never imports Cejel (AGPL-3.0-only):
// these tests put a stand-in `cejel` on PATH and check that darz passes the arguments through,
// returns the program's exit code, and reports a missing program as undefined.
//
// On Windows a global or local npm install puts a `cejel.cmd` shim on PATH, which Node will not
// spawn without a shell. The win32 cases below lay out the files an npm install writes (the
// `.cmd` shim, the extensionless sh shim beside it, and the package's script) and pass
// platform "win32", so they run on every platform; test/cejel-windows.test.ts runs the published
// Cejel through its real shim on the Windows CI job.
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { spawnCejel } from "../src/cejel.js";

const isWindows = process.platform === "win32";

function stubOnPath(exit: number): { dir: string; argsFile: string } {
  const dir = mkdtempSync(join(tmpdir(), "darz-cejel-"));
  const argsFile = join(dir, "args.txt");
  const script = join(dir, "cejel");
  writeFileSync(script, `#!/bin/sh\nprintf '%s\\n' "$@" > "${argsFile}"\nexit ${exit}\n`);
  chmodSync(script, 0o755);
  return { dir, argsFile };
}

describe.skipIf(isWindows)("spawnCejel", () => {
  for (const exit of [0, 1, 2]) {
    it(`runs cejel from PATH with the arguments unchanged and returns its exit code ${exit}`, async () => {
      const { dir, argsFile } = stubOnPath(exit);
      const args = ["attest", "o/r", "--release", "v1.0.0", "--gate", "a file with spaces.json", "--out", "x"];
      const code = await spawnCejel(args, { PATH: dir }, "ignore");
      expect(code).toBe(exit);
      expect(readFileSync(argsFile, "utf8")).toBe(args.join("\n") + "\n");
    });
  }

  it("returns undefined when no cejel is on PATH", async () => {
    const empty = mkdtempSync(join(tmpdir(), "darz-nocejel-"));
    expect(await spawnCejel(["attest"], { PATH: empty }, "ignore")).toBeUndefined();
  });
});

// The .cmd shim npm (cmd-shim) writes for a global install, with its CRLF line ends.
function npmCmdShim(target: string): string {
  return [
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
    `endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\${target}" %*`,
    "",
  ].join("\r\n");
}

// The .cmd shim pnpm (@zkochan/cmd-shim) writes.
function pnpmCmdShim(target: string): string {
  return [
    "@SETLOCAL",
    '@IF EXIST "%~dp0\\node.exe" (',
    `  "%~dp0\\node.exe"  "%~dp0\\${target}" %*`,
    ") ELSE (",
    "  @SET PATHEXT=%PATHEXT:;.JS;=;%",
    `  node  "%~dp0\\${target}" %*`,
    ")",
    "",
  ].join("\r\n");
}

// Lays out what `npm install --global @cejel/cejel` writes into its prefix: cejel.cmd, the
// extensionless sh shim (which Windows does not run), and the package's script, here a stand-in
// that records its arguments as JSON and exits with `exit`.
function npmInstallOnPath(
  exit: number,
  shim: (target: string) => string = npmCmdShim,
): { dir: string; argsFile: string; shFile: string } {
  const dir = mkdtempSync(join(tmpdir(), "darz-cejel-win-"));
  const argsFile = join(dir, "args.json");
  const shFile = join(dir, "sh-ran.txt");
  const rel = ["node_modules", "@cejel", "cejel", "dist", "bin.js"];
  const script = join(dir, ...rel);
  mkdirSync(dirname(script), { recursive: true });
  writeFileSync(
    script,
    `require("node:fs").writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)));\nprocess.exit(${exit});\n`,
  );
  writeFileSync(join(dirname(script), "..", "package.json"), '{"name":"@cejel/cejel","type":"commonjs"}\n');
  writeFileSync(join(dir, "cejel.cmd"), shim(rel.join("\\")));
  const sh = join(dir, "cejel");
  writeFileSync(sh, `#!/bin/sh\necho ran > "${shFile}"\nexit 99\n`);
  chmodSync(sh, 0o755);
  return { dir, argsFile, shFile };
}

// Characters cmd.exe would act on if an argument ever reached it: spaces, &, |, <, >, ^, %, !,
// parentheses, double and single quotes, backslashes before a quote, and an empty argument.
const hostileArgs = [
  "attest",
  "o/r",
  "--gate",
  'C:\\Release files\\gate & co ^ 100% "q" \'x\' (1).json',
  "%PATH%",
  "!PATHEXT!",
  "a|b<c>d",
  'tail\\"quote',
  "trailing\\",
  "",
  "--out",
  "x y",
];

describe("spawnCejel on win32 (an npm-installed cejel.cmd)", () => {
  for (const exit of [0, 1, 2, 64]) {
    it(`runs the shim's script with the arguments byte for byte and returns its exit code ${exit}`, async () => {
      const { dir, argsFile, shFile } = npmInstallOnPath(exit);
      const code = await spawnCejel(hostileArgs, { PATH: dir }, "ignore", "win32");
      expect(code).toBe(exit);
      expect(JSON.parse(readFileSync(argsFile, "utf8"))).toEqual(hostileArgs);
      expect(() => readFileSync(shFile)).toThrow();
    });
  }

  it("runs a pnpm-written cejel.cmd the same way", async () => {
    const { dir, argsFile } = npmInstallOnPath(3, pnpmCmdShim);
    expect(await spawnCejel(hostileArgs, { PATH: dir }, "ignore", "win32")).toBe(3);
    expect(JSON.parse(readFileSync(argsFile, "utf8"))).toEqual(hostileArgs);
  });

  it("reads PATH and PATHEXT whatever their case, and a quoted PATH entry", async () => {
    const { dir, argsFile } = npmInstallOnPath(0);
    const empty = mkdtempSync(join(tmpdir(), "darz-nocejel-"));
    const env = { Path: `${empty};"${dir}"`, PathExt: ".COM;.EXE;.BAT;.CMD" };
    expect(await spawnCejel(["--version"], env, "ignore", "win32")).toBe(0);
    expect(JSON.parse(readFileSync(argsFile, "utf8"))).toEqual(["--version"]);
  });

  it("returns undefined when no cejel is on PATH", async () => {
    const empty = mkdtempSync(join(tmpdir(), "darz-nocejel-"));
    expect(await spawnCejel(["attest"], { Path: empty }, "ignore", "win32")).toBeUndefined();
  });

  it("does not run a cejel.cmd it cannot read as an npm shim, and returns 70", async () => {
    const dir = mkdtempSync(join(tmpdir(), "darz-cejel-other-"));
    writeFileSync(join(dir, "cejel.cmd"), "@echo off\r\necho %*\r\n");
    expect(await spawnCejel(["attest"], { PATH: dir }, "ignore", "win32")).toBe(70);
  });
});
