// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Barg Labs

// darz attest runs Cejel's release certificate command, `cejel attest`, as a separate program.
// Cejel is AGPL-3.0-only and Darz is Apache-2.0: Darz neither bundles nor imports it. The user
// installs @cejel/cejel themselves; src/program.ts finds `cejel` on PATH and runs it.
import { type Env, spawnProgram } from "./program.js";

const NOT_SHIM =
  "darz attest: the cejel.cmd on PATH is not an npm shim, so darz cannot run it without a shell. Reinstall Cejel with npm install --global @cejel/cejel.\n";

/**
 * Runs `cejel` from the PATH in `env` with `args` unchanged (no shell), and resolves to its exit
 * code. Resolves to undefined when no `cejel` program is found. A run ended by a signal resolves
 * to 70, Darz's internal-error code. On Windows it runs the script an npm or pnpm `cejel.cmd`
 * shim names with Node, never through cmd.exe; a `cejel.cmd` that is not such a shim resolves
 * to 70 (src/program.ts).
 */
export function spawnCejel(
  args: string[],
  env: Env = process.env,
  stdio: "inherit" | "ignore" = "inherit",
  platform: NodeJS.Platform = process.platform,
): Promise<number | undefined> {
  return spawnProgram("cejel", args, env, stdio, platform, NOT_SHIM);
}
