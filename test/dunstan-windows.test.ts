// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// Runs on the `windows` CI job, after `npm install --global dunstan@0.1.29`, with
// DARZ_REAL_DUNSTAN=1: spawnDunstan against the published Dunstan and the dunstan.cmd shim npm
// really wrote, no stand-in program. Elsewhere it is skipped.
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { spawnDunstan } from "../src/dunstan.js";

const real = process.platform === "win32" && process.env.DARZ_REAL_DUNSTAN === "1";

describe.runIf(real)("spawnDunstan against the npm-installed Dunstan on Windows", () => {
  it("finds the global dunstan.cmd and runs dunstan --version, exit 0", async () => {
    expect(await spawnDunstan(["--version"], process.env, "inherit")).toBe(0);
  });

  it("returns the same exit code as dunstan check run from cmd.exe", async () => {
    const args = ["check", "--darz-no-such-option"];
    const viaCmd = spawnSync("cmd.exe", ["/d", "/s", "/c", `dunstan ${args.join(" ")}`], { stdio: "ignore" });
    expect(viaCmd.status).not.toBe(0);
    expect(await spawnDunstan(args, process.env, "ignore")).toBe(viaCmd.status);
  });
});
