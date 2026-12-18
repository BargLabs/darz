// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// Runs on the `windows` CI job, after `npm install --global @cejel/cejel@0.7.0`, with
// DARZ_REAL_CEJEL=1: spawnCejel against the published Cejel and the cejel.cmd shim npm really
// wrote, no stand-in program. Elsewhere it is skipped.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { spawnCejel } from "../src/cejel.js";

const real = process.platform === "win32" && process.env.DARZ_REAL_CEJEL === "1";

function realShim(): string {
  const key = Object.keys(process.env).sort().find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  for (const entry of (process.env[key] ?? "").split(";")) {
    const dir = entry.replace(/^"(.*)"$/, "$1");
    if (dir !== "" && existsSync(join(dir, "cejel.cmd"))) return join(dir, "cejel.cmd");
  }
  throw new Error("no cejel.cmd on PATH: the windows job installs @cejel/cejel globally first");
}

describe.runIf(real)("spawnCejel against the npm-installed Cejel on Windows", () => {
  it("finds the global cejel.cmd and runs cejel --version, exit 0", async () => {
    expect(await spawnCejel(["--version"], process.env, "inherit")).toBe(0);
  });

  it("returns the same exit code as cejel run from cmd.exe", async () => {
    const args = ["attest", "--darz-no-such-option"];
    const viaCmd = spawnSync("cmd.exe", ["/d", "/s", "/c", `cejel ${args.join(" ")}`], { stdio: "ignore" });
    expect(viaCmd.status).not.toBe(0);
    expect(await spawnCejel(args, process.env, "ignore")).toBe(viaCmd.status);
  });

  it("passes hostile arguments byte for byte through a copy of the shim npm wrote", async () => {
    const text = readFileSync(realShim(), "utf8");
    const m = /"%~?dp0%?\\([^"]+)"\s+%\*/.exec(text);
    expect(m).not.toBeNull();
    const dir = mkdtempSync(join(tmpdir(), "darz-cejel-realshim-"));
    const argsFile = join(dir, "args.json");
    const script = join(dir, ...m![1]!.split("\\"));
    mkdirSync(dirname(script), { recursive: true });
    writeFileSync(join(dirname(script), "package.json"), '{"type":"commonjs"}\n');
    writeFileSync(
      script,
      `require("node:fs").writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)));\nprocess.exit(5);\n`,
    );
    writeFileSync(join(dir, "cejel.cmd"), text);
    const args = ["attest", 'C:\\Release files\\gate & co ^ 100% "q" (1).json', "%PATH%", "!PATHEXT!", "a|b<c>d", "trailing\\", ""];
    const env = { ...process.env };
    for (const k of Object.keys(env)) if (k.toUpperCase() === "PATH") delete env[k];
    env.PATH = dir;
    expect(await spawnCejel(args, env, "ignore")).toBe(5);
    expect(JSON.parse(readFileSync(argsFile, "utf8"))).toEqual(args);
  });
});
